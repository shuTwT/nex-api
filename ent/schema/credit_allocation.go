package schema

import (
	"time"

	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
)

// CreditAllocation records the original source of each reserved amount.
// A null subscriptionId denotes the user's general balance.
type CreditAllocation struct{ ent.Schema }

func (CreditAllocation) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Table: "CreditAllocation"}}
}
func (CreditAllocation) Fields() []ent.Field {
	return []ent.Field{
		field.String("id").DefaultFunc(NewCUID),
		field.String("apiUsageId").StorageKey("apiUsageId"),
		field.String("subscriptionId").StorageKey("subscriptionId").Optional(),
		field.Int("credits").Positive(),
		field.Time("createdAt").StorageKey("createdAt").Default(time.Now),
	}
}
func (CreditAllocation) Edges() []ent.Edge {
	return []ent.Edge{
		edge.To("usage", ApiUsage.Type).Unique().Required().Field("apiUsageId").Annotations(entsql.OnDelete(entsql.Cascade)),
		edge.To("subscription", Subscription.Type).Unique().Field("subscriptionId").Annotations(entsql.OnDelete(entsql.Restrict)),
	}
}
func (CreditAllocation) Indexes() []ent.Index {
	return []ent.Index{index.Fields("apiUsageId").StorageKey("CreditAllocation_usage_idx")}
}
