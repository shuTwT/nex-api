package schema

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/edge"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"time"
)

type Ticket struct{ ent.Schema }

func (Ticket) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Table: "Ticket"}}
}
func (Ticket) Fields() []ent.Field {
	return []ent.Field{
		field.String("userId").StorageKey("userId"), field.String("subject"), field.String("category"), field.String("reference").Default(""), field.String("status"),
		field.Time("createdAt").StorageKey("createdAt").Default(time.Now), field.Time("updatedAt").StorageKey("updatedAt").Default(time.Now).UpdateDefault(time.Now),
	}
}
func (Ticket) Edges() []ent.Edge {
	return []ent.Edge{
		edge.From("owner", User.Type).Ref("tickets").Field("userId").Unique().Required(),
		edge.To("messages", TicketMessage.Type).StorageKey(edge.Symbol("TicketMessage_ticketId_fkey")).Annotations(entsql.OnDelete(entsql.Cascade)),
	}
}
func (Ticket) Indexes() []ent.Index {
	return []ent.Index{
		index.Fields("userId", "updatedAt").StorageKey("Ticket_user_updated_idx"), index.Fields("status", "updatedAt").StorageKey("Ticket_status_updated_idx"),
	}
}

type TicketMessage struct{ ent.Schema }

func (TicketMessage) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Table: "TicketMessage"}}
}
func (TicketMessage) Fields() []ent.Field {
	return []ent.Field{
		field.Int("ticketId").StorageKey("ticketId"), field.String("authorId").StorageKey("authorId"), field.Bool("staff"), field.String("action"), field.String("body"), field.Time("createdAt").StorageKey("createdAt").Default(time.Now),
	}
}
func (TicketMessage) Edges() []ent.Edge {
	return []ent.Edge{edge.From("ticket", Ticket.Type).Ref("messages").Field("ticketId").Unique().Required()}
}
func (TicketMessage) Indexes() []ent.Index {
	return []ent.Index{index.Fields("ticketId", "id").StorageKey("TicketMessage_ticket_id_idx")}
}
