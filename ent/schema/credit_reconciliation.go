package schema

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
)

// CreditReconciliation keeps a bounded diagnostic sample for each completed run.
type CreditReconciliation struct{ ent.Schema }

func (CreditReconciliation) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Table: "CreditReconciliation"}}
}
func (CreditReconciliation) Fields() []ent.Field {
	return []ent.Field{
		field.String("id").DefaultFunc(NewCUID),
		field.Time("startedAt").StorageKey("startedAt"),
		field.Int64("durationMs").StorageKey("durationMs"),
		field.String("status"), field.Int("discrepancies"), field.String("details"),
	}
}
func (CreditReconciliation) Indexes() []ent.Index {
	return []ent.Index{index.Fields("startedAt", "id").StorageKey("CreditReconciliation_started_idx")}
}
