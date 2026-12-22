package stats

import (
	"fmt"
	"time"
)

const (
	usagePrefix = "v1:usage:"
	trendPrefix = "v1:trend:"
)

type RequestEvent struct {
	UserID  string
	Alias   string
	Credits float64
	At      time.Time
}

type KeyMatrix struct{}

func NewKeyMatrix() KeyMatrix { return KeyMatrix{} }

func (KeyMatrix) GlobalCredits(hour time.Time) string {
	return usagePrefix + "global:credits:" + hourKey(hour)
}

func (KeyMatrix) APICredits(alias string, hour time.Time) string {
	return usagePrefix + "api:" + alias + ":credits:" + hourKey(hour)
}

func (KeyMatrix) UserCredits(userID string, hour time.Time) string {
	return usagePrefix + "user:" + userID + ":credits:" + hourKey(hour)
}

func (KeyMatrix) UserAPICredits(userID, alias string, hour time.Time) string {
	return usagePrefix + "user:" + userID + ":api:" + alias + ":credits:" + hourKey(hour)
}

func (KeyMatrix) GlobalRequestTrend(hour time.Time) string {
	return trendPrefix + "global:requests:" + hourKey(hour)
}

func (KeyMatrix) APIRequestTrend(alias string, hour time.Time) string {
	return trendPrefix + "api:" + alias + ":requests:" + hourKey(hour)
}

func (KeyMatrix) UserAPIRequestTrend(userID, alias string, hour time.Time) string {
	return trendPrefix + "user:" + userID + ":api:" + alias + ":requests:" + hourKey(hour)
}

func hourKey(value time.Time) string {
	return fmt.Sprintf("%d", value.UTC().Truncate(time.Hour).Unix())
}
