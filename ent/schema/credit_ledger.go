package schema

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
)

// CreditLedger stores signed changes per balance source. The deterministic ID
// combines the event type and originating record ID, including allocation IDs.
type CreditLedger struct{ ent.Schema }

func (CreditLedger) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Table: "CreditLedger"}}
}

func (CreditLedger) Fields() []ent.Field {
	return []ent.Field{
		field.String("id"),
		field.String("userId").StorageKey("userId"),
		field.String("kind"),
		field.String("source"),
		field.String("subscriptionId").StorageKey("subscriptionId").Optional(),
		field.String("reference"),
		field.Int("credits"),
		field.Int64("atMicros").StorageKey("atMicros"),
		field.Bool("estimated").Default(false),
	}
}

func (CreditLedger) Edges() []ent.Edge {
	return []ent.Edge{
		edge.To("user", User.Type).Unique().Required().Field("userId").Annotations(entsql.OnDelete(entsql.Restrict)),
	}
}

func (CreditLedger) Indexes() []ent.Index {
	return []ent.Index{
		index.Fields("userId", "atMicros", "id").StorageKey("CreditLedger_user_time_idx"),
		index.Fields("reference", "kind").StorageKey("CreditLedger_reference_kind_idx"),
	}
}
