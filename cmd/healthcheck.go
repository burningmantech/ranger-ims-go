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

package cmd

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const healthCheckLong = "Perform a health check against an IMS server"

var healthCheckCommand = command{
	name:    "healthcheck",
	summary: "Perform a health check against an IMS server",
	run:     runHealthCheck,
}

func runHealthCheck(ctx context.Context, args []string, std stdio) (exitCode int) {
	fs := newFlagSet("healthcheck", healthCheckLong, std)
	serverURL := fs.String("server-url", "", "The server URL and port of an IMS server (required)")
	// Production's healthcheck still says --server_url. Remove this once it's migrated.
	fs.StringVar(serverURL, "server_url", "", "Deprecated: use --server-url")
	if code, ok := parseFlags(fs, args); !ok {
		return code
	}
	if code, ok := requireFlag(fs, "server-url"); !ok {
		return code
	}
	return runHealthCheckInternal(ctx, *serverURL)
}

func runHealthCheckInternal(ctx context.Context, serverURL string) int {
	client := http.Client{Timeout: time.Second * 5}

	pingURL, err := url.JoinPath(serverURL, "ims/api/ping")
	must(err)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, pingURL, nil)
	must(err)

	// #nosec G704 // SSRF via taint analysis. The URL is hardcoded.
	resp, err := client.Do(req)
	must(err)

	body, err := io.ReadAll(resp.Body)
	must(err)
	_ = resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		fmt.Println("wanted status code 200, got", resp.StatusCode) //nolint:forbidigo
		return 5
	}
	if strings.TrimSpace(string(body)) != "ack" {
		fmt.Printf("wanted response of 'ack', got '%v'\n", string(body)) //nolint:forbidigo
		return 6
	}
	fmt.Println("OK") //nolint:forbidigo
	return 0
}
