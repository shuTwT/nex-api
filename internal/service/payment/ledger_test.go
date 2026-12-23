package payment

import (
	"log/slog"
	"testing"
	"time"

	"github.com/shuTwT/nex-api/internal/infra/config"
	"github.com/shuTwT/nex-api/internal/infra/database"
)

func TestLedgerMixedOffsetsAndSources(t *testing.T) {
	ctx := t.Context()
	db, err := database.Open(ctx, config.Database{URL: "file:" + t.TempDir() + "/ledger.db"}, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	user := db.User.Create().SetName("Test").SetEmail("test@example.org").SetUsername("test").SetPassword("unused").SaveX(ctx)
	cat := db.ApiCategory.Create().SetName("Tools").SetDescription("").SaveX(ctx)
	api := db.Api.Create().SetName("Test").SetAlias("test").SetCategory(cat).SetMethod("GET").SetDescription("").SetEndpoint("/test").SetPricing(5).SaveX(ctx)
	at := time.Date(2025, 1, 1, 6, 30, 0, 0, time.FixedZone("SGT", 8*3600))
	plan := db.Subscription.Create().SetUserId(user.ID).SetPlanName("Plan").SetPrice(1).SetCredits(10).SetRemainingCredits(10).SetStartDate(at).SetEndDate(at.Add(24 * time.Hour)).SaveX(ctx)
	usage := db.ApiUsage.Create().SetUserId(user.ID).SetApiId(api.ID).SetStatus("failed").SetCredits(5).SetCreatedAt(at.UTC().Add(time.Hour)).SaveX(ctx)
	db.CreditAllocation.Create().SetApiUsageId(usage.ID).SetSubscriptionId(plan.ID).SetCredits(3).SaveX(ctx)
	db.CreditAllocation.Create().SetApiUsageId(usage.ID).SetCredits(2).SaveX(ctx)
	service, _ := NewService(db, "")
	rows, n, err := service.Ledger(ctx, user.ID, 1, 10)
	if err != nil || n != 6 || len(rows) != 6 || rows[0].Kind != "到期" || rows[5].At != "2024-12-31T22:30:00.000Z" {
		t.Fatalf("ledger %v %d %v", rows, n, err)
	}
	if last, count, e := service.Ledger(ctx, user.ID, 3, 3); e != nil || count != 6 || len(last) != 0 {
		t.Fatal(last, count, e)
	}
	sums := map[string]int{}
	for _, r := range rows {
		sums[r.Source] += r.Credits
	}
	if len(sums) != 2 || sums["Plan"] != 0 || sums["通用积分"] != 0 {
		t.Fatal(sums)
	}
}
