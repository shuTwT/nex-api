package stats

import "time"

func (s *Store) usageKeys(event RequestEvent, hour time.Time) []string {
	keys := []string{s.matrix.GlobalCredits(hour)}
	keys = append(keys, s.matrix.APICredits(event.Alias, hour))
	if event.UserID != "" {
		keys = append(keys, s.matrix.UserCredits(event.UserID, hour), s.matrix.UserAPICredits(event.UserID, event.Alias, hour))
	}
	return keys
}

func (s *Store) trendKeys(event RequestEvent, hour time.Time) []string {
	keys := []string{s.matrix.GlobalRequestTrend(hour)}
	keys = append(keys, s.matrix.APIRequestTrend(event.Alias, hour))
	if event.UserID != "" {
		keys = append(keys, s.matrix.UserAPIRequestTrend(event.UserID, event.Alias, hour))
	}
	return keys
}
