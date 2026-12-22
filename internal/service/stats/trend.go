package stats

import (
	"context"
	"fmt"
	"slices"
	"time"
)

func (s *Store) APIRequestTrend(ctx context.Context, alias string, hours int) ([]int64, error) {
	return s.requestTrend(ctx, hours, func(hour time.Time) string {
		return s.matrix.APIRequestTrend(alias, hour)
	})
}

func (s *Store) MCPRequestTrend(ctx context.Context, identifier string, hours int) ([]int64, error) {
	return s.requestTrend(ctx, hours, func(hour time.Time) string {
		return s.matrix.MCPRequestTrend(identifier, hour)
	})
}

func (s *Store) UserAPIRequestTrend(ctx context.Context, userID, alias string, hours int) ([]int64, error) {
	return s.requestTrend(ctx, hours, func(hour time.Time) string {
		return s.matrix.UserAPIRequestTrend(userID, alias, hour)
	})
}

func (s *Store) UserMCPRequestTrend(ctx context.Context, userID, identifier string, hours int) ([]int64, error) {
	return s.requestTrend(ctx, hours, func(hour time.Time) string {
		return s.matrix.UserMCPRequestTrend(userID, identifier, hour)
	})
}

func (s *Store) GlobalRequestTrend(ctx context.Context, hours int) ([]int64, error) {
	return s.requestTrend(ctx, hours, s.matrix.GlobalRequestTrend)
}

func (s *Store) requestTrend(ctx context.Context, hours int, key func(time.Time) string) ([]int64, error) {
	if ctx == nil {
		return nil, fmt.Errorf("stats: context is nil")
	}
	if hours < 1 {
		return []int64{}, nil
	}
	if hours > maxTrendHours {
		hours = maxTrendHours
	}
	now := s.now().UTC().Truncate(time.Hour)
	keys := make([]string, 0, hours)
	for offset := hours - 1; offset >= 0; offset-- {
		keys = append(keys, key(now.Add(-time.Duration(offset)*time.Hour)))
	}
	values, err := s.client.MGet(ctx, keys...).Result()
	if err != nil {
		return nil, fmt.Errorf("read request trend: %w", err)
	}
	trend := make([]int64, len(values))
	for index, value := range values {
		if parsed, ok := redisValueInt64(value); ok {
			trend[index] = parsed
		}
	}
	return trend, nil
}

// RecentAPICalls sums the same 24 hourly buckets displayed in the marketplace.
func (s *Store) RecentAPICalls(ctx context.Context, aliases []string) (map[string]int64, error) {
	return s.recentCalls(ctx, aliases, s.matrix.APIRequestTrend)
}

func (s *Store) RecentMCPCalls(ctx context.Context, identifiers []string) (map[string]int64, error) {
	return s.recentCalls(ctx, identifiers, s.matrix.MCPRequestTrend)
}

func (s *Store) recentCalls(ctx context.Context, names []string, key func(string, time.Time) string) (map[string]int64, error) {
	const hours = 24
	now := s.now().UTC().Truncate(time.Hour)
	counts := make(map[string]int64, len(names))
	// Bound the size of each Redis command when ranking the full catalog.
	for batch := range slices.Chunk(names, 64) {
		keys := make([]string, 0, len(batch)*hours)
		for _, name := range batch {
			for offset := range hours {
				keys = append(keys, key(name, now.Add(-time.Duration(offset)*time.Hour)))
			}
		}
		values, err := s.client.MGet(ctx, keys...).Result()
		if err != nil {
			return nil, fmt.Errorf("read recent calls: %w", err)
		}
		for i, v := range values {
			if n, ok := redisValueInt64(v); ok {
				counts[batch[i/hours]] += n
			}
		}
	}
	return counts, nil
}
