package main

import (
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"math"

	"github.com/labstack/echo/v4"
)

//go:embed character/portrait-v1.json
var portraitCatalog []byte

//go:embed character/wardrobe-v1.json
var wardrobeCatalog []byte

type faceStyle map[string]float64

type portraitRules struct {
	SaveVersion int            `json:"saveVersion"`
	ChoiceMax   map[string]int `json:"choiceMax"`
	Sliders     map[string]bool
}

func readPortraitRules() portraitRules {
	var spec struct {
		SaveVersion  int                                   `json:"saveVersion"`
		ChoiceMax    map[string]int                        `json:"choiceMax"`
		Regions      map[string]map[string]json.RawMessage `json:"regions"`
		ShapeChoices map[string][]json.RawMessage          `json:"shapeChoices"`
	}
	if err := json.Unmarshal(portraitCatalog, &spec); err != nil {
		panic(err)
	}
	var wardrobe struct {
		Hair   []json.RawMessage `json:"hairStyles"`
		Outfit []json.RawMessage `json:"outfits"`
		Dye    []json.RawMessage `json:"fabricDyes"`
	}
	if err := json.Unmarshal(wardrobeCatalog, &wardrobe); err != nil {
		panic(err)
	}
	spec.ChoiceMax["hair"], spec.ChoiceMax["outfit"], spec.ChoiceMax["robe"] = len(wardrobe.Hair)-1, len(wardrobe.Outfit)-1, len(wardrobe.Dye)-1
	for key, choices := range spec.ShapeChoices {
		spec.ChoiceMax[key] = len(choices) - 1
	}
	rules := portraitRules{spec.SaveVersion, spec.ChoiceMax, make(map[string]bool)}
	for _, region := range spec.Regions {
		for id := range region {
			if rules.Sliders[id] {
				panic("duplicate portrait control: " + id)
			}
			rules.Sliders[id] = true
		}
	}
	return rules
}

var portraitSpec = readPortraitRules()

// The wire format remains a flat v1 face. Missing controls in historical saves
// take the neutral slider value, independently of generation defaults.
func parseFace(raw map[string]json.RawMessage) (faceStyle, error) {
	f := faceStyle{}
	for id := range portraitSpec.Sliders {
		f[id] = 0
	}
	for id := range portraitSpec.ChoiceMax {
		f[id] = 0
	}
	for id, field := range raw {
		var n *float64
		if err := json.Unmarshal(field, &n); err != nil || n == nil || math.IsNaN(*n) || math.IsInf(*n, 0) {
			return nil, errors.New("角色参数必须是有效数值")
		}
		switch {
		case id == "version":
			if *n != float64(portraitSpec.SaveVersion) {
				return nil, errors.New("角色档案版本无效")
			}
		case portraitSpec.Sliders[id]:
			if math.Abs(*n) > 1 {
				return nil, errors.New("五官参数超出范围")
			}
		default:
			max, ok := portraitSpec.ChoiceMax[id]
			if !ok {
				return nil, fmt.Errorf("未知角色参数 %s", id)
			}
			if *n != math.Trunc(*n) || *n < 0 || *n > float64(max) {
				return nil, errors.New("角色选项超出范围")
			}
		}
		f[id] = *n
	}
	if _, ok := f["version"]; !ok {
		return nil, errors.New("缺少角色档案版本")
	}
	return f, nil
}
func (a *api) appearanceOf(uid int) (*faceStyle, error) {
	var text string
	err := a.db.QueryRow("SELECT style FROM character_faces WHERE uid=?", uid).Scan(&text)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var raw map[string]json.RawMessage
	if err = json.Unmarshal([]byte(text), &raw); err != nil {
		return nil, err
	}
	f, err := parseFace(raw)
	if err != nil {
		return nil, err
	}
	return &f, nil
}
func (a *api) appearance(c echo.Context) error {
	uid := c.Get("user").(user).ID
	if c.Request().Method == "GET" {
		f, err := a.appearanceOf(uid)
		if err != nil {
			return err
		}
		return c.JSON(200, f)
	}
	var raw map[string]json.RawMessage
	if decode(c, &raw) != nil {
		return fail(c, 400, "角色参数无效")
	}
	f, err := parseFace(raw)
	if err != nil {
		return fail(c, 400, err.Error())
	}
	data, err := json.Marshal(f)
	if err != nil {
		return err
	}
	_, err = a.db.Exec("INSERT INTO character_faces(uid,style) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET style=excluded.style", uid, string(data))
	if err != nil {
		return err
	}
	return c.JSON(200, f)
}
