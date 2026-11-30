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

package api

import (
	"github.com/stretchr/testify/assert"
	"testing"
)

func TestIMSEventType(t *testing.T) {
	t.Parallel()

	assert.Equal(t, "Incident", IMSEvent{EventData: IMSEventData{IncidentNumber: 1}}.eventName())
	assert.Equal(t, "FieldReport", IMSEvent{EventData: IMSEventData{FieldReportNumber: 1}}.eventName())
	assert.Equal(t, "Visit", IMSEvent{EventData: IMSEventData{VisitNumber: 1}}.eventName())
	assert.Equal(t, "InitialEvent", IMSEvent{EventData: IMSEventData{InitialEvent: true}}.eventName())
	assert.Equal(t, "UnknownEvent", IMSEvent{}.eventName())
}
