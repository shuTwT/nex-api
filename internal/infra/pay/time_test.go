package pay

import (
	"testing"
	"time"
)

func TestPaymentTime(t *testing.T) {
	want := time.Date(2026, 12, 23, 17, 30, 0, 0, time.UTC)
	for _, v := range []string{"2026-12-24 01:30:00", "2026-12-24T01:30:00+08:00", "2026-12-23T17:30:00Z"} {
		if got := paymentTime(v); got != want {
			t.Fatal(v, got)
		}
	}
	if !paymentTime("").IsZero() {
		t.Fatal("missing time must use settlement fallback")
	}
}
