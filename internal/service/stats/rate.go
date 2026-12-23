package stats

import (
	"context"
	"time"

	"github.com/redis/go-redis/v9"
	"github.com/shuTwT/nex-api/ent"
	"github.com/shuTwT/nex-api/internal/service/credits"
	"github.com/shuTwT/nex-api/internal/service/settings"
)

// Redis time and a per-user sequence keep concurrent requests distinct across replicas.
var rateWindow = redis.NewScript(`
local t = redis.call('TIME')
local now = t[1]*1000000+t[2]
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-1000000)
local n = redis.call('ZCARD',KEYS[1])
local limit = tonumber(ARGV[1])
if limit < 0 then return {n,tonumber(redis.call('GET',KEYS[3]) or '0')} end
if limit > 0 and n >= limit then
 redis.call('INCR',KEYS[3]); redis.call('EXPIRE',KEYS[3],172800)
 return {0,0}
end
local seq = redis.call('INCR',KEYS[2])
redis.call('ZADD',KEYS[1],now,seq)
redis.call('EXPIRE',KEYS[1],2); redis.call('EXPIRE',KEYS[2],3)
return {1,0}
`)

func (s *Store) rate(ctx context.Context, id string, limit int) ([]int64, error) {
	k := "v1:qps:{" + id + "}"
	return rateWindow.Run(ctx, s.client, []string{k, k + ":seq", k + ":" + s.now().UTC().Format(time.DateOnly)}, limit).Int64Slice()
}
func (s *Store) Allow(db *ent.Client) func(context.Context, string) (bool, error) {
	return func(ctx context.Context, id string) (bool, error) {
		b, err := credits.Active(ctx, db, id, s.now())
		if err != nil {
			return false, err
		}
		limit := b.QPSLimit
		if limit == 0 {
			ops, e := settings.ReadOperations(ctx, db)
			if e != nil {
				return false, e
			}
			limit = ops.QPS
		}
		result, err := s.rate(ctx, id, limit)
		if err != nil {
			if limit == 0 {
				return true, nil
			}
			return false, err
		}
		return result[0] == 1, nil
	}
}

func (s *Store) Rate(ctx context.Context, id string) (int64, int64, error) {
	result, err := s.rate(ctx, id, -1)
	if err != nil {
		return 0, 0, err
	}
	return result[0], result[1], nil
}
