package stats

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	_ "github.com/mattn/go-sqlite3"
	"github.com/shuTwT/nex-api/ent/enttest"
	"github.com/shuTwT/nex-api/internal/infra/database/redistest"
)

func TestSharedRateWindow(t *testing.T) {
	ctx := t.Context()
	db := enttest.Open(t, "sqlite3", "file:"+t.TempDir()+"/rate.db?_fk=1")
	defer db.Close()
	client := redistest.New(t)
	s, _ := NewStore(client)
	allow := s.Allow(db)
	u := db.User.Create().SetUsername("example").SetEmail("test@example.org").SetPassword("unused").SaveX(ctx)
	k := "v1:qps:{" + u.ID + "}"
	defer client.Del(context.Background(), k, k+":seq", k+":"+time.Now().UTC().Format(time.DateOnly))
	db.SystemSetting.Create().SetKey("defaultQps").SetValue("1").SetCategory("operation").SaveX(ctx)
	for _, limit := range []int{2, 4} {
		db.Subscription.Create().SetUserId(u.ID).SetPlanName("plan").SetPrice(1).SetCredits(10).SetRemainingCredits(0).SetQpsLimit(limit).SetEndDate(time.Now().Add(time.Hour)).SaveX(ctx)
	}
	var wg sync.WaitGroup
	var passed atomic.Int32
	for range 12 {
		wg.Go(func() {
			ok, err := allow(ctx, u.ID)
			if err != nil {
				t.Error(err)
			}
			if ok {
				passed.Add(1)
			}
		})
	}
	wg.Wait()
	q, n, err := s.Rate(ctx, u.ID)
	if err != nil || q != 4 || n != 8 || passed.Load() != 4 {
		t.Fatalf("rate=%d limited=%d passed=%d err=%v", q, n, passed.Load(), err)
	}
	time.Sleep(1050 * time.Millisecond)
	if ok, err := allow(ctx, u.ID); err != nil || !ok {
		t.Fatal(ok, err)
	}
}
