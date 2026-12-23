package payment

import (
	"math"
	"math/big"
	"strconv"
)

// Use the decimal values exchanged over JSON. A charge must be payable in
// whole fen, but an individual credit can cost less than one fen.
func rechargeCredits(amount, price float64) (int, bool) {
	if amount <= 0 || price <= 0 || math.IsInf(amount, 0) || math.IsInf(price, 0) || math.IsNaN(amount) || math.IsNaN(price) {
		return 0, false
	}
	decimal := func(value float64) *big.Rat {
		r, _ := new(big.Rat).SetString(strconv.FormatFloat(value, 'f', -1, 64))
		return r
	}
	charge := decimal(amount)
	if !new(big.Rat).Mul(charge, big.NewRat(100, 1)).IsInt() || amount > (1<<53-1)/100.0 {
		return 0, false
	}
	ratio := new(big.Rat).Quo(charge, decimal(price))
	count := new(big.Int).Quo(ratio.Num(), ratio.Denom())
	if !count.IsInt64() || count.Sign() <= 0 || count.Int64() > 1<<53-1 {
		return 0, false
	}
	return int(count.Int64()), true
}
