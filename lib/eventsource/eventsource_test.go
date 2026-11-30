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

package eventsource

import (
	"bufio"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type conn struct {
	status int
	header http.Header
	r      *bufio.Reader
	close  func() error
}

func connect(t *testing.T, url string) conn {
	t.Helper()
	req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, url, nil)
	require.NoError(t, err)
	resp, err := http.DefaultClient.Do(req)
	require.NoError(t, err)
	t.Cleanup(func() { _ = resp.Body.Close() })
	return conn{status: resp.StatusCode, header: resp.Header, r: bufio.NewReader(resp.Body), close: resp.Body.Close}
}

// readEvent reads lines up to and including the blank line that ends an event.
func readEvent(t *testing.T, r *bufio.Reader) string {
	t.Helper()
	var b strings.Builder
	for {
		line, err := r.ReadString('\n')
		require.NoError(t, err)
		b.WriteString(line)
		if line == "\n" {
			return b.String()
		}
	}
}

// waitForSubscribers waits until n handlers have subscribed, so that a
// following Publish reaches them.
func waitForSubscribers(tb testing.TB, s *Server, n int) {
	tb.Helper()
	require.Eventually(tb, func() bool {
		s.mu.Lock()
		defer s.mu.Unlock()
		return len(s.subs) == n
	}, 5*time.Second, time.Millisecond)
}

func TestHandlerSendsInitialThenPublished(t *testing.T) {
	t.Parallel()
	s := NewServer(DefaultBufferSize)
	srv := httptest.NewServer(s.Handler(func() Event {
		return Event{ID: "7", Event: "Hello", Data: `{"a":1}`}
	}))
	t.Cleanup(srv.Close)

	c := connect(t, srv.URL)
	r := c.r
	assert.Equal(t, http.StatusOK, c.status)
	assert.Equal(t, "text/event-stream; charset=utf-8", c.header.Get("Content-Type"))
	assert.Equal(t, "id: 7\nevent: Hello\ndata: {\"a\":1}\n\n", readEvent(t, r))

	waitForSubscribers(t, s, 1)
	s.Publish(Event{ID: "8", Event: "Incident", Data: "x"})
	assert.Equal(t, "id: 8\nevent: Incident\ndata: x\n\n", readEvent(t, r))
}

func TestHandlerWithoutInitial(t *testing.T) {
	t.Parallel()
	s := NewServer(DefaultBufferSize)
	srv := httptest.NewServer(s.Handler(nil))
	t.Cleanup(srv.Close)

	r := connect(t, srv.URL).r
	waitForSubscribers(t, s, 1)
	s.Publish(Event{Data: "only data"})
	assert.Equal(t, "data: only data\n\n", readEvent(t, r))
}

func TestMultilineDataIsSplit(t *testing.T) {
	t.Parallel()
	s := NewServer(DefaultBufferSize)
	srv := httptest.NewServer(s.Handler(nil))
	t.Cleanup(srv.Close)

	r := connect(t, srv.URL).r
	waitForSubscribers(t, s, 1)
	s.Publish(Event{ID: "1", Data: "one\ntwo"})
	assert.Equal(t, "id: 1\ndata: one\ndata: two\n\n", readEvent(t, r))
}

func TestPublishReachesEverySubscriber(t *testing.T) {
	t.Parallel()
	s := NewServer(DefaultBufferSize)
	srv := httptest.NewServer(s.Handler(nil))
	t.Cleanup(srv.Close)

	r1 := connect(t, srv.URL).r
	r2 := connect(t, srv.URL).r
	waitForSubscribers(t, s, 2)
	s.Publish(Event{ID: "1", Data: "hi"})
	assert.Equal(t, "id: 1\ndata: hi\n\n", readEvent(t, r1))
	assert.Equal(t, "id: 1\ndata: hi\n\n", readEvent(t, r2))
}

func TestCloseEndsStreamsAndRefusesNewOnes(t *testing.T) {
	t.Parallel()
	s := NewServer(DefaultBufferSize)
	srv := httptest.NewServer(s.Handler(nil))
	t.Cleanup(srv.Close)

	r := connect(t, srv.URL).r
	waitForSubscribers(t, s, 1)
	s.Close()
	_, err := r.ReadString('\n')
	require.Error(t, err)

	assert.Equal(t, http.StatusServiceUnavailable, connect(t, srv.URL).status)
}

func TestSlowSubscriberIsDropped(t *testing.T) {
	t.Parallel()
	s := NewServer(1)
	ch, ok := s.subscribe()
	require.True(t, ok)

	s.Publish(Event{Data: "fits"})
	s.Publish(Event{Data: "overflows"})

	assert.Equal(t, "fits", (<-ch).Data)
	_, open := <-ch
	assert.False(t, open)
	s.mu.Lock()
	assert.Empty(t, s.subs)
	s.mu.Unlock()
}

func TestDisconnectUnsubscribes(t *testing.T) {
	t.Parallel()
	s := NewServer(DefaultBufferSize)
	srv := httptest.NewServer(s.Handler(nil))
	t.Cleanup(srv.Close)

	c := connect(t, srv.URL)
	waitForSubscribers(t, s, 1)
	require.NoError(t, c.close())
	waitForSubscribers(t, s, 0)
}
