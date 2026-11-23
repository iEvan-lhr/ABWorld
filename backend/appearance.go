package main

import (
	"database/sql"
	"encoding/json"
	"github.com/labstack/echo/v4"
	"math"
)

type faceStyle struct {
	Version int     `json:"version"`
	Width   float64 `json:"width"`
	Jaw     float64 `json:"jaw"`
	Eyes    float64 `json:"eyes"`
	Nose    float64 `json:"nose"`
	Chin    float64 `json:"chin"`
	Skin    int     `json:"skin"`
	Robe    int     `json:"robe"`
}

func (a *api) appearanceOf(uid int) (*faceStyle, error) {
	var raw string
	e := a.db.QueryRow("SELECT style FROM character_faces WHERE uid=?", uid).Scan(&raw)
	if e == sql.ErrNoRows {
		return nil, nil
	}
	if e != nil {
		return nil, e
	}
	var face faceStyle
	e = json.Unmarshal([]byte(raw), &face)
	return &face, e
}
func (a *api) appearance(c echo.Context) error {
	uid := c.Get("user").(user).ID
	if c.Request().Method == "GET" {
		f, e := a.appearanceOf(uid)
		if e != nil {
			return e
		}
		return c.JSON(200, f)
	}
	var f faceStyle
	if decode(c, &f) != nil || f.Version != 1 || f.Skin < 0 || f.Skin > 4 || f.Robe < 0 || f.Robe > 5 {
		return fail(c, 400, "角色参数无效")
	}
	for _, v := range []float64{f.Width, f.Jaw, f.Eyes, f.Nose, f.Chin} {
		if math.IsNaN(v) || math.Abs(v) > 1 {
			return fail(c, 400, "五官参数超出范围")
		}
	}
	raw, e := json.Marshal(f)
	if e != nil {
		return e
	}
	_, e = a.db.Exec("INSERT INTO character_faces(uid,style) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET style=excluded.style", uid, string(raw))
	if e != nil {
		return e
	}
	return c.JSON(200, f)
}
