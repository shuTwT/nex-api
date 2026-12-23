package ent

import (
	"context"
	"entgo.io/ent/dialect/sql"
)

// ReportRows allows read-only reports spanning unrelated Ent schemas to use
// the same driver and transaction as the calling service. Caller closes rows.
func (c *Client) ReportRows(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	var rows sql.Rows
	if err := c.driver.Query(ctx, query, args, &rows); err != nil {
		return nil, err
	}
	return &rows, nil
}
