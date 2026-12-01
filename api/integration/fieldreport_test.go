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

package integration_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	imsjson "github.com/burningmantech/ranger-ims-go/json"
	"github.com/burningmantech/ranger-ims-go/lib/rand"
	"github.com/stretchr/testify/require"
)

func sampleFieldReport1(eventName string) imsjson.FieldReport {
	return imsjson.FieldReport{
		Event:   eventName,
		Summary: new("my summary!"),
		ReportEntries: []imsjson.ReportEntry{
			{Text: "This is some report text lol"},
			{Text: ""},
		},
	}
}

func TestCreateAndGetFieldReport(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	srv := newServer(t)

	apisAdmin := srv.admin(ctx)
	apisNonAdmin := srv.alice(ctx)

	// Use the admin JWT to create a new event,
	// then give the normal user Reporter role on that event
	eventName := rand.NonCryptoText()
	_, resp := apisAdmin.createEvent(ctx, imsjson.Event{Name: &eventName})
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	resp = apisAdmin.addReporter(ctx, eventName, userAliceHandle)
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.NoError(t, resp.Body.Close())

	// Use normal user to create a new Field Report
	fieldReportReq := sampleFieldReport1(eventName)
	entryReq := fieldReportReq.ReportEntries[0]
	num := apisNonAdmin.newFieldReportSuccess(ctx, fieldReportReq)
	fieldReportReq.Number = num

	{
		// Use normal user to fetch that Field Report from the API and check it over
		retrievedFieldReport, resp := apisNonAdmin.getFieldReport(ctx, eventName, num)
		require.Equal(t, http.StatusOK, resp.StatusCode)
		require.NoError(t, resp.Body.Close())
		require.NotNil(t, retrievedFieldReport)
		requireEqualFieldReport(t, fieldReportReq, retrievedFieldReport)
		require.Len(t, retrievedFieldReport.ReportEntries, 2)

		// The first report entry will be the system entry. The second should be the one we sent in the request
		retrievedUserEntry := retrievedFieldReport.ReportEntries[1]
		retrievedUserEntry.ID = 0
		require.WithinDuration(t, time.Now(), retrievedUserEntry.Created, 5*time.Minute)
		retrievedUserEntry.Created = time.Time{}
		entryReq.Author = userAliceHandle
		entryReq.Stricken = new(false)
		require.Equal(t, entryReq, retrievedUserEntry)
	}

	{
		// Now get the field report via the GetFieldReports (plural) endpoint,
		// which returns it without its report entries
		retrievedFieldReports, resp := apisNonAdmin.getFieldReports(ctx, eventName)
		require.Equal(t, http.StatusOK, resp.StatusCode)
		require.NoError(t, resp.Body.Close())
		require.Len(t, retrievedFieldReports, 1)
		item := retrievedFieldReports[0]
		require.Equal(t, eventName, item.Event)
		require.Equal(t, num, item.Number)
		require.Equal(t, *fieldReportReq.Summary, item.Summary)
		require.Nil(t, item.Incident)
		require.Equal(t, userAliceHandle, item.Author)
		require.WithinDuration(t, time.Now(), item.Created, 5*time.Minute)
		require.WithinDuration(t, time.Now(), item.LastModified, 5*time.Minute)
	}
}

func TestCreateAndUpdateFieldReport(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	srv := newServer(t)

	apisAdmin := srv.admin(ctx)
	apisAlice := srv.alice(ctx)

	// Use the admin JWT to create a new event,
	// give itself Writer role,
	// then give the normal user Reporter role on that event
	eventName := rand.NonCryptoText()
	_, resp := apisAdmin.createEvent(ctx, imsjson.Event{Name: &eventName})
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	resp = apisAdmin.addWriter(ctx, eventName, userAdminHandle)
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	resp = apisAdmin.addReporter(ctx, eventName, userAliceHandle)
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.NoError(t, resp.Body.Close())

	// Use normal user to create a new Field Report
	fieldReportReq := sampleFieldReport1(eventName)
	num := apisAlice.newFieldReportSuccess(ctx, fieldReportReq)
	fieldReportReq.Number = num

	retrievedNewFieldReport, resp := apisAlice.getFieldReport(ctx, eventName, num)
	require.NoError(t, resp.Body.Close())

	// Now let's update the FR. First let's try just adding an incident number.
	updates := imsjson.FieldReport{
		Event:    fieldReportReq.Event,
		Number:   num,
		Incident: new(int32(12345)),
		ReportEntries: []imsjson.ReportEntry{
			{
				Text: "new details!",
			},
			{
				Text: "",
			},
		},
	}

	resp = apisAlice.updateFieldReport(ctx, eventName, num, updates)
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.NoError(t, resp.Body.Close())

	retrievedFieldReportAfterUpdate, resp := apisAlice.getFieldReport(ctx, eventName, num)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	requireEqualFieldReport(t, retrievedNewFieldReport, retrievedFieldReportAfterUpdate)

	// now let's set all fields to empty
	updates = imsjson.FieldReport{
		Event:         fieldReportReq.Event,
		Number:        num,
		Summary:       new(""),
		Incident:      nil,
		ReportEntries: []imsjson.ReportEntry{},
	}
	resp = apisAlice.updateFieldReport(ctx, eventName, num, updates)
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	// then check the result
	retrievedFieldReportAfterUpdate, resp = apisAlice.getFieldReport(ctx, eventName, num)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	expected := imsjson.FieldReport{
		Event:    eventName,
		Number:   num,
		Summary:  nil,
		Incident: nil,
	}
	requireEqualFieldReport(t, expected, retrievedFieldReportAfterUpdate)

	// make an incident, then attach to it
	incidentNumber := apisAdmin.newIncidentSuccess(ctx, imsjson.Incident{
		Event: eventName,
	})
	// Alice is only a Reporter, so she can't attach it
	resp = apisAlice.attachFieldReportToIncident(ctx, eventName, num, incidentNumber)
	require.Equal(t, http.StatusForbidden, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	fieldReportAfterAttach, resp := apisAlice.getFieldReport(ctx, eventName, num)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	require.Nil(t, fieldReportAfterAttach.Incident)

	// but the admin, an Incident writer, can
	resp = apisAdmin.attachFieldReportToIncident(ctx, eventName, num, incidentNumber)
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.NoError(t, resp.Body.Close())

	// confirm it worked
	fieldReportAfterAttach, resp = apisAlice.getFieldReport(ctx, eventName, num)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	require.Equal(t, incidentNumber, *fieldReportAfterAttach.Incident)

	// Alice can't detach it either
	resp = apisAlice.detachFieldReportFromIncident(ctx, eventName, num)
	require.Equal(t, http.StatusForbidden, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	fieldReportAfterAttach, resp = apisAlice.getFieldReport(ctx, eventName, num)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	require.Equal(t, incidentNumber, *fieldReportAfterAttach.Incident)

	// the admin detaches it
	resp = apisAdmin.detachFieldReportFromIncident(ctx, eventName, num)
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.NoError(t, resp.Body.Close())

	// confirm it's detached
	fieldReportAfterDetach, resp := apisAlice.getFieldReport(ctx, eventName, num)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	require.Nil(t, fieldReportAfterDetach.Incident)

	// The Incident API used to accept a replacement Field Report list, which
	// silently dropped a concurrent writer's attachment. It's rejected now.
	resp = apisAdmin.updateIncident(ctx, eventName, num, imsjson.Incident{
		Event:        eventName,
		Number:       incidentNumber,
		FieldReports: &[]int32{num},
	})
	require.Equal(t, http.StatusBadRequest, resp.StatusCode)
	require.NoError(t, resp.Body.Close())

	// and it left the Field Report detached, rather than half-applying
	fieldReportAfterDetach, resp = apisAlice.getFieldReport(ctx, eventName, num)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	require.Nil(t, fieldReportAfterDetach.Incident)
}

func TestCreateAndAttachFileToFieldReport(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	srv := newServer(t)

	apisAdmin := srv.admin(ctx)
	apisNonAdmin := srv.alice(ctx)

	// Use the admin JWT to create a new event,
	// then give the normal user Reporter role on that event
	eventName := rand.NonCryptoText()
	_, resp := apisAdmin.createEvent(ctx, imsjson.Event{Name: &eventName})
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	resp = apisAdmin.addReporter(ctx, eventName, userAliceHandle)
	require.Equal(t, http.StatusNoContent, resp.StatusCode)
	require.NoError(t, resp.Body.Close())

	// Use normal user to create a new Field Report
	fieldReportReq := sampleFieldReport1(eventName)
	num := apisNonAdmin.newFieldReportSuccess(ctx, fieldReportReq)
	fieldReportReq.Number = num

	// Now we'll upload an attachment. The "file" will just be this slice of bytes.
	fileBytes := []byte("This is a text file maybe?")
	reID, resp := apisNonAdmin.attachFileToFieldReport(ctx, eventName, num, fileBytes)
	require.NoError(t, resp.Body.Close())
	require.Equal(t, http.StatusNoContent, resp.StatusCode)

	// Now call to fetch the attachment and check that it's the same as what we sent.
	returnedAttachment, resp := apisNonAdmin.getFieldReportAttachment(ctx, eventName, num, reID)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.NoError(t, resp.Body.Close())
	require.Equal(t, fileBytes, returnedAttachment)

	// Try to send something too large
	fileBytes = []byte(strings.Repeat("a", int(shared.cfg.Core.MaxRequestBytes+1)))
	_, resp = apisNonAdmin.attachFileToFieldReport(ctx, eventName, num, fileBytes)
	require.NoError(t, resp.Body.Close())
	require.Equal(t, http.StatusRequestEntityTooLarge, resp.StatusCode)
}

// requireEqualIncident is a hacky way of checking two incident responses are the same.
// It does not consider ReportEntries.
func requireEqualFieldReport(t *testing.T, before, after imsjson.FieldReport) {
	t.Helper()

	// These will always be different. Check them separately of this function
	before.ReportEntries, after.ReportEntries = nil, nil

	// If the timestamp field was set before, then check it's the same. Otherwise
	// see if it was set to some reasonable time for when the test was running
	if !before.Created.IsZero() {
		require.Equal(t, before.Created, after.Created)
	} else {
		require.WithinDuration(t, time.Now(), after.Created, 20*time.Minute)
	}
	before.Created, after.Created = time.Time{}, time.Time{}
	before.Version, after.Version = 0, 0
	// A request needn't say that a record isn't junk, but a response always does.
	require.Equal(t, before.Junk != nil && *before.Junk, after.Junk != nil && *after.Junk)
	before.Junk, after.Junk = nil, nil

	require.Equal(t, before, after)
}
