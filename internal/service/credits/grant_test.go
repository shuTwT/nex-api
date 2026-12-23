package credits

import (
	"testing"
	"time"
)

func TestCalculateEndDate_usesCalendarUnits(t *testing.T) {
	for _, test := range []struct {
		name, unit  string
		start, want time.Time
		duration    int
	}{
		{"day", "day", time.Date(2024, 1, 31, 12, 0, 0, 0, time.UTC), time.Date(2024, 2, 2, 12, 0, 0, 0, time.UTC), 2},
		{"week", "week", time.Date(2024, 1, 31, 12, 0, 0, 0, time.UTC), time.Date(2024, 2, 14, 12, 0, 0, 0, time.UTC), 2},
		{"month", "month", time.Date(2024, 1, 31, 12, 0, 0, 0, time.UTC), time.Date(2024, 3, 2, 12, 0, 0, 0, time.UTC), 1},
		{"year", "year", time.Date(2024, 2, 29, 12, 0, 0, 0, time.UTC), time.Date(2025, 3, 1, 12, 0, 0, 0, time.UTC), 1},
	} {
		t.Run(test.name, func(t *testing.T) {
			got, err := calculateEndDate(test.start, test.unit, test.duration)
			if err != nil {
				t.Fatal(err)
			}
			if !got.Equal(test.want) {
				t.Fatalf("end date = %s, want %s", got, test.want)
			}
		})
	}
}
