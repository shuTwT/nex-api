package pay

import "time"

// Alipay and the configured Epay gateways use Beijing time for zone-less values.
var beijing = time.FixedZone("UTC+8", 8*3600)

func paymentTime(value string) time.Time {
	if t, err := time.Parse(time.RFC3339Nano, value); err == nil {
		return t.UTC()
	}
	t, _ := time.ParseInLocation(time.DateTime, value, beijing)
	return t.UTC()
}
