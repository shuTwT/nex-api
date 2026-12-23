package credits

import (
	"testing"
	"time"

	"github.com/shuTwT/nex-api/ent"
)

func TestExpiryTiesAndQPSFallback(t *testing.T) {
	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)
	end := now.Add(time.Hour)
	empty, full := 0, 10
	rows := []*ent.Subscription{
		{ID: "later", StartDate: now, EndDate: end, IsActive: true, QpsLimit: 5, RemainingCredits: full},
		{ID: "b", StartDate: now.Add(-time.Hour), EndDate: end, IsActive: true, QpsLimit: 12, RemainingCredits: full},
		{ID: "a", StartDate: now.Add(-time.Hour), EndDate: end.In(time.FixedZone("+08", 8*3600)), IsActive: true, QpsLimit: 20, RemainingCredits: empty},
		{ID: "annual", StartDate: now, EndDate: end.Add(time.Hour), IsActive: true, QpsLimit: 3, RemainingCredits: full},
		{ID: "disabled", StartDate: now, EndDate: end, IsActive: false, QpsLimit: 999, RemainingCredits: full},
	}
	b := Evaluate(rows, now)
	if b.QPSLimit != 20 || b.Remaining != 30 || len(b.Subscriptions) != 4 {
		t.Fatalf("initial benefits: %+v", b)
	}
	for i, id := range []string{"a", "b", "later", "annual"} {
		if b.Subscriptions[i].ID != id {
			t.Fatalf("position %d: got %s, want %s", i, b.Subscriptions[i].ID, id)
		}
	}
	b = Evaluate(rows, end)
	if b.QPSLimit != 3 || b.Remaining != 10 || len(b.Subscriptions) != 1 {
		t.Fatalf("expiry: %+v", b)
	}
	b = Evaluate(rows, end.Add(time.Hour))
	if b.QPSLimit != 0 || b.Remaining != 0 || len(b.Subscriptions) != 0 {
		t.Fatalf("default: %+v", b)
	}
}
