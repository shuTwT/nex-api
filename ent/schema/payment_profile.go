package schema

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/field"
)

// PaymentProfile stores a distinct provider configuration once. Orders carry only its ID.
type PaymentProfile struct{ ent.Schema }

func (PaymentProfile) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Table: "PaymentProfile"}}
}
func (PaymentProfile) Fields() []ent.Field {
	return []ent.Field{
		field.String("id"),
		field.String("method").Immutable(),
		field.String("config").Immutable().Sensitive(),
	}
}
