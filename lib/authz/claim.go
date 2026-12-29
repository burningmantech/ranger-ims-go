//
// See the file COPYRIGHT for copyright information.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
//

package authz

import (
	"time"

	"github.com/burningmantech/ranger-ims-go/lib/conv"
	"github.com/golang-jwt/jwt/v5"
)

// TokenTypeAccess is the only value IMS now issues for the "tok" claim. IMS used
// to also issue "refresh" tokens, signed with the same key, and those must never
// pass as access tokens.
const TokenTypeAccess = "access"

type IMSClaims struct {
	jwt.RegisteredClaims

	Handle    string `json:"han"`
	TokenType string `json:"tok,omitempty"`
}

func (c IMSClaims) WithExpiration(t time.Time) IMSClaims {
	c.ExpiresAt = jwt.NewNumericDate(t)
	return c
}

func (c IMSClaims) WithIssuedAt(t time.Time) IMSClaims {
	c.IssuedAt = jwt.NewNumericDate(t)
	return c
}

func (c IMSClaims) WithIssuer(s string) IMSClaims {
	c.Issuer = s
	return c
}

func (c IMSClaims) WithSubject(s string) IMSClaims {
	c.Subject = s
	return c
}

func (c IMSClaims) WithRangerHandle(s string) IMSClaims {
	c.Handle = s
	return c
}

func (c IMSClaims) WithTokenType(tokenType string) IMSClaims {
	c.TokenType = tokenType
	return c
}

func (c IMSClaims) RangerHandle() string {
	return c.Handle
}

// DirectoryID returns the Ranger's ID in the directory, whether that's the
// Clubhouse or the IMS-native one.
// It returns -1 if the ID cannot be determined.
func (c IMSClaims) DirectoryID() int64 {
	sub, err := c.GetSubject()
	if err != nil {
		return -1
	}
	subN, err := conv.ParseInt64(sub)
	if err != nil {
		return -1
	}
	return subN
}
