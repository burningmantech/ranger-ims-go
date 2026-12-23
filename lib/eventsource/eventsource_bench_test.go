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
	"bytes"
	"net/http"
	"net/http/httptest"
	"runtime"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// A typical IMS event, about the size of a real one.
var benchEvent = Event{
	ID:    "123456",
	Event: "Incident",
	Data:  `{"event_id":42,"incident_number":1234}`,
}

// BenchmarkPublish measures the cost of Publish itself, with subscribers that
// are plain channels drained by goroutines, so no HTTP is involved.
func BenchmarkPublish_100ChannelSubscribers(b *testing.B) {
	s := NewServer(DefaultBufferSize)
	for range 100 {
		ch, ok := s.subscribe()
		require.True(b, ok)
		go func() {
			for range ch {
			}
		}()
	}
	b.Cleanup(s.Close)

	for b.Loop() {
		s.Publish(benchEvent)
	}
}

func BenchmarkFanout_10Subscribers(b *testing.B) {
	benchmarkFanout(b, 10)
}

func BenchmarkFanout_100Subscribers(b *testing.B) {
	benchmarkFanout(b, 100)
}

func BenchmarkFanout_1000Subscribers(b *testing.B) {
	benchmarkFanout(b, 1000)
}

// benchmarkFanout publishes b.N events to n real HTTP subscribers and stops the
// clock once every subscriber has read every event. One op is one published
// event; "deliveries/s" counts each event once per subscriber.
func benchmarkFanout(b *testing.B, n int) {
	b.Helper()
	s := NewServer(DefaultBufferSize)
	srv := httptest.NewServer(s.Handler(nil))
	b.Cleanup(srv.Close)
	b.Cleanup(s.Close)

	received := make([]atomic.Int64, n)
	dropped := atomic.Bool{}
	for i := range n {
		req, err := http.NewRequestWithContext(b.Context(), http.MethodGet, srv.URL, nil)
		require.NoError(b, err)
		resp, err := srv.Client().Do(req)
		require.NoError(b, err)
		b.Cleanup(func() { _ = resp.Body.Close() })
		go func() {
			sc := bufio.NewScanner(resp.Body)
			for sc.Scan() {
				if bytes.HasPrefix(sc.Bytes(), []byte("data: ")) {
					received[i].Add(1)
				}
			}
			if sc.Err() != nil {
				b.Error(sc.Err())
			}
			dropped.Store(true)
		}()
	}
	waitForSubscribers(b, s, n)

	minReceived := func() int64 {
		m := received[0].Load()
		for i := range received {
			m = min(m, received[i].Load())
		}
		return m
	}

	// The server drops a subscriber that falls DefaultBufferSize events behind,
	// so the publisher waits for the slowest one to keep within half of that.
	// That makes this the sustained rate every subscriber keeps up with, not a
	// burst rate.
	const window = DefaultBufferSize / 2
	b.ResetTimer()
	for i := range int64(b.N) {
		if i%16 == 0 {
			for i-minReceived() >= window {
				if dropped.Load() {
					b.Fatal("a subscriber was dropped")
				}
				runtime.Gosched()
			}
		}
		s.Publish(benchEvent)
	}
	deadline := time.Now().Add(time.Minute)
	for minReceived() < int64(b.N) {
		if dropped.Load() || time.Now().After(deadline) {
			b.Fatal("not every subscriber got every event")
		}
		runtime.Gosched()
	}
	b.StopTimer()

	secs := b.Elapsed().Seconds()
	b.ReportMetric(float64(b.N)/secs, "events/s")
	b.ReportMetric(float64(b.N)*float64(n)/secs, "deliveries/s")
}
