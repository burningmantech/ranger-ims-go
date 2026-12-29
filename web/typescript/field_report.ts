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

"use strict";

import * as ims from "./ims.ts";

let fieldReport: ims.FieldReport|null = null;

// Announces (to assistive tech) that someone else has changed this Field Report
// while it's open, which is otherwise a silent redraw of the page.
const remoteUpdates = ims.newRemoteUpdateAnnouncer("This Field Report was updated");

//
// Initialize UI
//

const el = {
    fieldReportNumber: ims.typedElement("field_report_number", HTMLInputElement),
    fieldReportSummary: ims.typedElement("field_report_summary", HTMLInputElement),
    incidentNumber: ims.typedElement("incident_number", HTMLInputElement),
    incidentNumberLink: ims.typedElement("incident_number_link", HTMLAnchorElement),
    createIncident: ims.typedElement("create_incident", HTMLButtonElement),
    verboseInstructions: ims.typedElement("verboseInstructions", HTMLDetailsElement),

    historyCheckbox: ims.typedElement("history_checkbox", HTMLInputElement),
    reportEntryAdd: ims.typedElement("report_entry_add", HTMLTextAreaElement),
    reportEntrySubmit: ims.typedElement("report_entry_submit", HTMLElement),
    attachFile: ims.typedElement("attach_file", HTMLInputElement),
    attachFileInput: ims.typedElement("attach_file_input", HTMLInputElement),

};

initFieldReportPage();

async function initFieldReportPage(): Promise<void> {
    const initResult = await ims.commonPageInit();
    if (!initResult.authInfo.authenticated) {
        await ims.redirectToLogin();
        return;
    }
    const canReadFieldReports = ims.eventAccess!.readIncidents || ims.eventAccess!.writeFieldReports;
    if (!canReadFieldReports) {
        ims.setErrorMessage(
            `You're not currently authorized to view Field Reports in Event "${ims.pathIds.eventName}".`
        );
        ims.hideLoadingOverlay();
        return;
    }

    el.createIncident.addEventListener("click", makeIncident);
    el.fieldReportSummary.addEventListener("change", editSummary);
    el.incidentNumber.addEventListener("change", (): Promise<void> => updateIncident(el.incidentNumber));
    ims.initReportEntryControls(attachFile);
    ims.initJunkControls("Field Report", frSendEdits);

    await loadAndDisplayFieldReport();

    if (fieldReport == null) {
        return;
    }

    ims.hideLoadingOverlay();

    // for a new field report
    if (fieldReport.number == null) {
        // assume that Rangers without Incident access ought to see the instructions by default
        if (!ims.eventAccess?.readIncidents && !ims.eventAccess?.writeIncidents) {
            el.verboseInstructions.open = true;
        }
        el.fieldReportSummary.focus();
    }

    // Warn the user if they're about to navigate away with unsaved text.
    window.addEventListener("beforeunload", function (e: BeforeUnloadEvent): void {
        if (el.reportEntryAdd.value !== "") {
            e.preventDefault();
        }
    });

    ims.requestEventSourceLock();

    ims.newFieldReportChannel().onmessage = async function (e: MessageEvent<ims.FieldReportBroadcast>): Promise<void> {
        const number = e.data.field_report_number;
        const eventId = e.data.event_id;
        const updateAll = e.data.update_all;

        if (updateAll || (eventId === ims.pathIds.eventId && number === ims.pathIds.fieldReportNumber)) {
            console.log(`Got field report update. number = ${number}, update_all = ${updateAll}`);
            await loadAndDisplayFieldReport();
            remoteUpdates.announceUpdate();
        }
    };

    // Keyboard shortcuts
    document.addEventListener("keydown", function(e: KeyboardEvent): void {
        // No shortcuts when an input field is active
        if (ims.blockKeyboardShortcutFieldActive()) {
            return;
        }

        // No shortcuts when ctrl, alt, or meta is being held down
        if (e.altKey || e.ctrlKey || e.metaKey) {
            return;
        }
        // a --> jump to add a new report entry
        if (e.key === "a") {
            e.preventDefault();
            // Scroll to report_entry_add field
            el.reportEntryAdd.focus();
            el.reportEntryAdd.scrollIntoView(true);
        }
        // h --> toggle showing system entries
        if (e.key.toLowerCase() === "h") {
            el.historyCheckbox.click();
        }
        // n --> new field report
        if (e.key.toLowerCase() === "n") {
            (window.open("./new", '_blank') as Window).focus();
        }
    });
    el.reportEntryAdd.addEventListener("keydown", function (e: KeyboardEvent): void {
        const submitEnabled = !el.reportEntrySubmit.classList.contains("disabled");
        if (submitEnabled && (ims.shortcutModifierHeld(e) || e.altKey) && e.key === "Enter") {
            ims.submitReportEntry();
        }
    });
}

//
// Load field report
//

async function loadFieldReport(): Promise<{err: string|null}> {
    let number: number|null;
    if (fieldReport == null) {
        // First time here.  Use page JavaScript initial value.
        number = ims.pathIds.fieldReportNumber??null;
    } else {
        // We have a field report already.  Use that number.
        number = fieldReport.number??null;
    }

    if (number == null) {
        fieldReport = {
            "number": null,
            "created": null,
        };
    } else {
        const {json, err} = await ims.fetchNoThrow<ims.FieldReport>(
            `${ims.urlReplace(url_fieldReports)}/${number}`, null);
        if (err != null) {
            ims.disableEditing();
            const message = "Failed to load field report: " + err;
            console.error(message);
            ims.setErrorMessage(message);
            return {err: message};
        }
        fieldReport = json;
    }
    return {err: null};
}

async function loadAndDisplayFieldReport(): Promise<void> {
    const {err} = await loadFieldReport();

    if (fieldReport == null || err != null) {
        console.log(err);
        ims.setErrorMessage(err??"");
        ims.hideLoadingOverlay();
        return;
    }

    drawTitle();
    drawNumber();
    ims.drawJunk(fieldReport.number, fieldReport.junk);
    drawIncident();
    drawSummary();
    ims.toggleShowHistory();
    ims.drawReportEntries(fieldReport.report_entries??[]);
    ims.clearErrorMessage();

    el.reportEntryAdd.addEventListener("input", ims.reportEntryEdited);

    if (ims.eventAccess?.writeFieldReports) {
        ims.enableEditing();
    } else {
        ims.disableEditing();
    }

    if (ims.eventAccess?.attachFiles) {
        el.attachFile.classList.remove("hidden");
    }
}

export async function updateIncident(el: HTMLInputElement): Promise<void> {
    // Only incident writers are allowed to attach/detach FRs from Incidents.
    if (!ims.eventAccess?.writeIncidents) {
        ims.controlHasError(el);
        await loadAndDisplayFieldReport();
        return;
    }
    let url: string|null = null;
    if (fieldReport?.incident && el.value === "") {
        // The FR is attached to an incident and the user wants to detach it.
        url = (
            `${ims.urlReplace(url_fieldReports)}/${fieldReport.number}` +
            `?action=detach&incident=${fieldReport.incident}`
        );
    } else {
        // The user wants to attach the FR to an incident.
        const incidentNumber = ims.parseInt10(el.value);
        if (incidentNumber == null || !fieldReport || !fieldReport?.number) {
            ims.controlHasError(el);
            return;
        }
        url = (
            `${ims.urlReplace(url_fieldReports)}/${fieldReport.number}` +
            `?action=attach&incident=${incidentNumber}`
        );
    }
    const {err} = await ims.fetchNoThrow(url, {
        body: JSON.stringify({}),
    });
    if (err != null) {
        ims.setErrorMessage(err);
        ims.controlHasError(el);
        return;
    }
    ims.controlHasSuccess(el);
    await loadAndDisplayFieldReport();
}

//
// Populate page title
//

function drawTitle(): void {
    const eventSuffix = ims.pathIds.eventName != null ? ` | ${ims.pathIds.eventName}` : "";
    document.title = `${ims.fieldReportAsString(fieldReport!)}${eventSuffix}`;
}


//
// Populate field report number
//

function drawNumber(): void {
    const number: number|string = fieldReport!.number??"(new)";
    el.fieldReportNumber.value = number.toString();
}

//
// Populate incident number or show "create incident" button
//

function drawIncident(): void {
    ims.setInputValue(el.incidentNumber, "");
    // Without Incident write access, the user can't set this field at all, so say
    // where the IMS# should go instead.
    const noIncidentPlaceholder = ims.eventAccess?.writeIncidents ? "(none)" : "(include in summary)";
    // New Field Report. There can be no Incident
    if (fieldReport!.number == null) {
        el.incidentNumber.placeholder = noIncidentPlaceholder;
        return;
    }
    // If there's an attached Incident, then show a link to it
    const incident = fieldReport!.incident;
    if (incident != null) {
        const incidentURL = ims.urlReplace(url_viewIncidentNumber).replace("<number>", incident.toString());
        ims.setInputValue(el.incidentNumber, incident.toString());
        el.incidentNumberLink.href = incidentURL;
    }
    el.incidentNumber.placeholder = noIncidentPlaceholder;
    // If there's no attached Incident, show a button for making
    // a new Incident
    if (incident == null && ims.eventAccess?.writeIncidents) {
        el.createIncident.classList.remove("hidden");
    } else {
        el.createIncident.classList.add("hidden");
    }
    if (ims.eventAccess?.writeIncidents) {
        el.incidentNumber.readOnly = false;
        el.incidentNumber.classList.remove("form-control-static");
    }
}


//
// Populate field report summary
//

function drawSummary(): void {
    el.fieldReportSummary.placeholder = "One-line summary. **Pretty-please include an IMS# here**";
    if (fieldReport!.summary) {
        ims.setInputValue(el.fieldReportSummary, fieldReport!.summary);
        el.fieldReportSummary.placeholder = "";
        return;
    }

    ims.setInputValue(el.fieldReportSummary, ims.summarizeIncidentOrFR(fieldReport!));
}


//
// Editing
//

// Sequences frSendEdits calls, so that rapid autosaves don't race one another.
const chainMutation = ims.newMutationChain(remoteUpdates.noteLocalEdit);

function frSendEdits(edits: ims.FieldReport): Promise<{err:string|null}> {
    return chainMutation((): Promise<{err:string|null}> => frSendEditsNow(edits));
}

async function frSendEditsNow(edits: ims.FieldReport): Promise<{err:string|null}> {
    if (fieldReport == null) {
        return {err: "fieldReport is null!"};
    }
    const number = fieldReport.number;
    let url = ims.urlReplace(url_fieldReports);

    if (number == null) {
        // No fields are required for a new FR, nothing to do here
    } else {
        // We're editing an existing field report.
        edits.number = number;
        url += `/${number}`;
    }

    const {resp, err} = await ims.fetchNoThrow(url, {
        body: JSON.stringify(edits),
    });
    if (err != null) {
        const message = `Failed to apply edit: ${err}`;
        console.log(message);
        await loadAndDisplayFieldReport();
        ims.setErrorMessage(message);
        return {err: message};
    }
    if (number == null) {
        // We created a new field report.
        // We need to find out the created field report number so that
        // future edits don't keep creating new resources.

        const newNumber: string|null = resp?.headers.get("IMS-Field-Report-Number")??null;
        // Check that we got a value back
        if (newNumber == null) {
            return {err: "No IMS-Field-Report-Number header provided."};
        }

        const newAsNumber = ims.parseInt10(newNumber);
        // Check that the value we got back is valid
        if (newAsNumber == null) {
            return {err: "Non-integer IMS-Field-Report-Number header provided: " + newAsNumber};
        }

        // Store the new number in our field report object
        ims.pathIds.fieldReportNumber = fieldReport.number = newAsNumber;

        // Update browser history to update URL
        drawTitle();
        window.history.pushState(
            null, document.title,
            `${ims.urlReplace(url_viewFieldReports)}/${newNumber}`
        );

        // Fetch auth info again with the newly updated URL, just to update
        // the action log.
        await ims.getAuthInfo();
    }

    await loadAndDisplayFieldReport();
    return {err: null};
}
ims.setSendEdits(frSendEdits);

export async function editSummary(): Promise<void> {
    await ims.editFromElement(el.fieldReportSummary, "summary");
}

//
// Make a new incident and attach this Field Report to it
//

export async function makeIncident(): Promise<void> {
    // A second click mustn't make a second Incident.
    if (el.createIncident.disabled) {
        return;
    }
    el.createIncident.disabled = true;
    try {
        await makeIncidentNow();
    } finally {
        el.createIncident.disabled = false;
    }
}

async function makeIncidentNow(): Promise<void> {
    // Create the new incident
    const incidentsURL = ims.urlReplace(url_incidents);

    if (fieldReport == null) {
        ims.setErrorMessage("fieldReport is null!");
        return;
    }

    const incident: ims.Incident = {
        "summary": fieldReport.summary??"",
    };
    const {resp, err} = await ims.fetchNoThrow(incidentsURL, {
        body:JSON.stringify(incident),
    });
    if (err != null || resp == null) {
        ims.disableEditing();
        ims.setErrorMessage(`Failed to create incident: ${err}`);
        return;
    }
    const incidentNumber = ims.parseInt10(resp.headers.get("IMS-Incident-Number"));
    if (incidentNumber == null) {
        ims.disableEditing();
        ims.setErrorMessage("Failed to create incident: no IMS Incident Number provided");
        return;
    }
    fieldReport.incident = incidentNumber;

    // Attach this FR to that new incident
    const attachToIncidentUrl =
        `${ims.urlReplace(url_fieldReports)}/${fieldReport.number}` +
        `?action=attach&incident=${fieldReport.incident}`;
    const {err: attachErr} = await ims.fetchNoThrow(attachToIncidentUrl, {
        body: JSON.stringify({}),
    });
    if (attachErr != null) {
        ims.disableEditing();
        ims.setErrorMessage(`Failed to attach field report: ${attachErr}`);
        return;
    }
    // Put the Field Report's author on the new Incident. The create endpoint
    // ignores "rangers", so this is its own request.
    const author = fieldReport.report_entries?.[0]?.author;
    let rangerErr: string|null = null;
    if (author) {
        const rangerURL = ims.urlReplace(url_incidentRanger)
            .replace("<incident_number>", incidentNumber.toString())
            .replace("<ranger_name>", encodeURIComponent(author));
        ({err: rangerErr} = await ims.fetchNoThrow(rangerURL, {
            body: JSON.stringify({handle: author}),
        }));
    }
    console.log("Created and attached to new incident " + incidentNumber);
    await loadAndDisplayFieldReport();
    if (rangerErr != null) {
        ims.setErrorMessage(`Created Incident ${incidentNumber}, but failed to add ${author} to it: ${rangerErr}`);
    }
}


// The success callback for a report entry strike call.
async function frOnStrikeSuccess(): Promise<void> {
    await loadAndDisplayFieldReport();
    ims.clearErrorMessage();
}
ims.setOnStrikeSuccess(frOnStrikeSuccess);

// Handle for the pending "Uploaded ✓" revert, so a fresh upload can cancel a
// stale revert from a previous one.
let attachFileRevertTimeout: number|null = null;

export async function attachFile(): Promise<void> {
    if (attachFileRevertTimeout != null) {
        window.clearTimeout(attachFileRevertTimeout);
        attachFileRevertTimeout = null;
    }
    if (ims.pathIds.fieldReportNumber == null) {
        // Field Report doesn't exist yet.  Create it first.
        const {err} = await frSendEdits({});
        if (err != null) {
            return;
        }
    }
    const formData = new FormData();

    for (const f of el.attachFileInput.files??[]) {
        // this must match the key sought by the server
        formData.append("imsAttachment", f);
    }

    const attachURL = ims.urlReplace(url_fieldReportAttachments)
        .replace("<field_report_number>", (ims.pathIds.fieldReportNumber??"").toString());

    el.attachFile.disabled = true;
    el.attachFile.value = "Uploading ...";
    try {
        const {err} = await ims.uploadWithReportEntryText(attachURL, formData, (progress: string): void => {
            el.attachFile.value = `Uploading ${progress}`;
        });
        if (err != null) {
            const message = `Failed to attach file: ${err}`;
            ims.setErrorMessage(message);
            el.attachFile.value = "Attach file";
            return;
        }
        ims.clearErrorMessage();
        await loadAndDisplayFieldReport();

        // Brief confirmation, then revert.
        el.attachFile.value = "Uploaded ✓";
        attachFileRevertTimeout = window.setTimeout((): void => {
            el.attachFile.value = "Attach file";
            attachFileRevertTimeout = null;
        }, 2000);
    } finally {
        // Clear the picked file even when the upload failed. A change event on
        // the file input is what starts an upload, so leaving the value set
        // would make picking the same file again do nothing at all.
        el.attachFileInput.value = "";
        el.attachFile.disabled = false;
    }
}
