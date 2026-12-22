package stats

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

const (
	usageRetention = 24 * time.Hour * 31
	trendRetention = 24 * time.Hour * 31
	maxTrendHours  = 168
)

var ErrNilRedis = errors.New("stats: redis client is nil")

type Store struct {
	client redis.UniversalClient
	matrix KeyMatrix
	now    func() time.Time
}

func NewStore(client redis.UniversalClient) (*Store, error) {
	if client == nil {
		return nil, ErrNilRedis
	}
	return &Store{client: client, matrix: NewKeyMatrix(), now: time.Now}, nil
}

func (s *Store) Increment(ctx context.Context, event RequestEvent) error {
	if err := validateEvent(ctx, event); err != nil {
		return err
	}

	hour := event.At
	if hour.IsZero() {
		hour = s.now()
	}
	hour = hour.UTC().Truncate(time.Hour)

	usageKeys := s.usageKeys(event, hour)
	trendKeys := s.trendKeys(event, hour)
	_, err := s.client.Pipelined(ctx, func(pipe redis.Pipeliner) error {
		for _, key := range trendKeys {
			pipe.Incr(ctx, key)
			pipe.Expire(ctx, key, trendRetention)
		}
		if event.Credits > 0 {
			for _, key := range usageKeys {
				pipe.IncrByFloat(ctx, key, event.Credits)
				pipe.Expire(ctx, key, usageRetention)
			}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("increment stats: %w", err)
	}
	return nil
}

func (s *Store) HourlyUsageTrend(ctx context.Context, userID string, hours int) ([]float64, error) {
	if ctx == nil {
		return nil, errors.New("stats: context is nil")
	}
	if hours < 1 {
		return []float64{}, nil
	}
	if hours > maxTrendHours {
		hours = maxTrendHours
	}
	now := s.now().UTC().Truncate(time.Hour)
	keys := make([]string, 0, hours)
	legacyKeys := make([]string, 0, hours)
	for offset := hours - 1; offset >= 0; offset-- {
		hour := now.Add(-time.Duration(offset) * time.Hour)
		if userID == "" {
			keys = append(keys, s.matrix.GlobalCredits(hour))
			legacyKeys = append(legacyKeys, "global:usage:hourly:"+hourKey(hour))
			continue
		}
		keys = append(keys, s.matrix.UserCredits(userID, hour))
		legacyKeys = append(legacyKeys, "user:usage:hourly:"+userID+":"+hourKey(hour))
	}
	values, err := s.client.MGet(ctx, append(keys, legacyKeys...)...).Result()
	if err != nil {
		return nil, fmt.Errorf("read hourly usage: %w", err)
	}
	trend := make([]float64, hours)
	for i := range trend {
		if value, ok := redisValueFloat(values[i]); ok {
			trend[i] = value
			continue
		}
		if value, ok := redisValueFloat(values[i+hours]); ok {
			trend[i] = value
		}
	}
	return trend, nil
}
