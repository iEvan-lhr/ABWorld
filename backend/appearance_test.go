package main

import (
	"encoding/json"
	"testing"
)

func TestCatalogPortraitV1(t *testing.T) {
	samples := []struct {
		input string
		valid bool
	}{
		{`{"version":1,"hair":3,"outfit":1}`, true},
		{`{"version":1,"hair":17,"outfit":15,"robe":11,"lidFold":-0.81,"philtrum":0.65}`, true},
		{`{"version":1,"eyeShape":3,"noseShape":3,"mouthShape":3}`, true},
		{`{"version":1,"noseShape":4}`, false},
		{`{"version":1,"lidFold":1.1}`, false}, {`{"version":2}`, false},
		{`{"version":1,"philtrum":"0.1"}`, false}, {`{"version":1,"philtrum":null}`, false},
		{`{"version":1,"outfit":16}`, false}, {`{"version":1,"eyeShape":2.1}`, false},
		{`{"version":1,"futureTypo":0.1}`, false},
	}
	for _, sample := range samples {
		var raw map[string]json.RawMessage
		if err := json.Unmarshal([]byte(sample.input), &raw); err != nil {
			t.Fatal(err)
		}
		face, err := parseFace(raw)
		if (err == nil) != sample.valid {
			t.Fatalf("%s: %v", sample.input, err)
		}
		if !sample.valid {
			continue
		}
		for k := range portraitSpec.Sliders {
			if _, ok := face[k]; !ok {
				t.Fatalf("missing default %s", k)
			}
		}
		if _, old := raw["lidFold"]; !old && face["lidFold"] != 0 {
			t.Fatal("legacy neutral value")
		}
		if value, ok := raw["philtrum"]; ok {
			var wanted float64
			_ = json.Unmarshal(value, &wanted)
			if face["philtrum"] != wanted {
				t.Fatal("lost sculpt")
			}
		}
	}
}
