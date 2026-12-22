package stats

import (
	"testing"
	"time"
)

func TestKeyMatrix_usesVersionedNamespaces(t *testing.T) {
	matrix := NewKeyMatrix()
	hour := time.Date(2026, 7, 30, 14, 37, 0, 0, time.FixedZone("test", 8*60*60))

	if got, want := matrix.UserAPICredits("u-1", "weather", hour), "v1:usage:user:u-1:api:weather:credits:1785391200"; got != want {
		t.Fatalf("user usage key = %q, want %q", got, want)
	}
}
