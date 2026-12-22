package stats

import (
	"context"
	"fmt"
	"strconv"
	"strings"
)

func validateEvent(ctx context.Context, event RequestEvent) error {
	if ctx == nil {
		return fmt.Errorf("stats: context is nil")
	}
	if strings.TrimSpace(event.Alias) == "" {
		return fmt.Errorf("stats: alias is empty")
	}
	if event.Credits < 0 {
		return fmt.Errorf("stats: credits cannot be negative")
	}
	return nil
}

func redisValueString(value any) (string, bool) {
	switch typed := value.(type) {
	case string:
		return typed, true
	case nil:
		return "", false
	default:
		return fmt.Sprint(typed), true
	}
}

func redisValueInt64(value any) (int64, bool) {
	raw, ok := redisValueString(value)
	if !ok {
		return 0, false
	}
	parsed, err := strconv.ParseInt(raw, 10, 64)
	return parsed, err == nil
}

func redisValueFloat(value any) (float64, bool) {
	raw, ok := redisValueString(value)
	if !ok {
		return 0, false
	}
	parsed, err := strconv.ParseFloat(raw, 64)
	return parsed, err == nil
}
