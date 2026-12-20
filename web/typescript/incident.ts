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

let incident: ims.Incident|null = null;

// Announces (to assistive tech) that someone else has changed this Incident
// while it's open, which is otherwise a silent redraw of the page.
const remoteUpdates = ims.newRemoteUpdateAnnouncer("This Incident was updated");

let allIncidentTypes: ims.IncidentType[] = [];

let allEvents: ims.EventData[]|null = null;

let places: ims.Places = {};

//
// Initialize UI
//

const el = {
    incidentNumber: ims.typedElement("incident_number", HTMLInputElement),
    incidentSummary: ims.typedElement("incident_summary", HTMLInputElement),
    incidentState: ims.typedElement("incident_state", HTMLSelectElement),
    startedDatetime: ims.typedElement("started_datetime", HTMLInputElement) as ims.FlatpickrHTMLInputElement,

    locationName: ims.typedElement("incident_location_name", HTMLInputElement),
    locationAddress: ims.typedElement("incident_location_address", HTMLInputElement),
    locationDescription: ims.typedElement("incident_location_description", HTMLInputElement),

    rangerAdd: ims.typedElement("ranger_add", HTMLInputElement),
    rangerHandles: ims.typedElement("ranger_handles", HTMLDataListElement),
    rangersList: ims.typedElement("incident_rangers_list", HTMLElement),
    rangersLiTemplate: ims.typedElement("incident_rangers_li_template", HTMLTemplateElement),
    visitRangersLiTemplate: ims.typedElement("incident_visit_rangers_li_template", HTMLTemplateElement),
    onDutyLink: ims.typedElement("onduty_link", HTMLAnchorElement),
    cruiseDirectionLink: ims.typedElement("cruise_direction_link", HTMLAnchorElement),
    onDutyAdd: ims.typedElement("on_duty_add", HTMLButtonElement),
    onDutyModal: ims.typedElement("onDutyModal", HTMLDialogElement),
    onDutyAt: ims.typedElement("on_duty_at", HTMLInputElement) as ims.FlatpickrHTMLInputElement,
    onDutyAtNow: ims.typedElement("on_duty_at_now", HTMLButtonElement),
    onDutyFilter: ims.typedElement("on_duty_filter", HTMLInputElement),
    onDutyMessage: ims.typedElement("on_duty_message", HTMLElement),
    onDutyList: ims.typedElement("on_duty_list", HTMLUListElement),
    onDutyLiTemplate: ims.typedElement("on_duty_li_template", HTMLTemplateElement),
    onDutyGroupTemplate: ims.typedElement("on_duty_group_template", HTMLTemplateElement),
    onDutyOtherHeading: ims.typedElement("on_duty_other_heading", HTMLElement),
    onDutyOtherList: ims.typedElement("on_duty_other_list", HTMLUListElement),
    onDutySubmit: ims.typedElement("on_duty_submit", HTMLButtonElement),

    incidentTypeAdd: ims.typedElement("incident_type_add", HTMLInputElement),
    incidentTypes: ims.typedElement("incident_types", HTMLDataListElement),
    incidentTypesList: ims.typedElement("incident_types_list", HTMLUListElement),
    incidentTypesLiTemplate: ims.typedElement("incident_types_li_template", HTMLTemplateElement),
    incidentTypeInfo: ims.typedElement("incident-type-info", HTMLUListElement),
    incidentTypeInfoTemplate: ims.typedElement("incident-type-info-template", HTMLTemplateElement),
    showIncidentTypeInfo: ims.typedElement("show-incident-type-info", HTMLElement),

    placesList: ims.typedElement("places-list", HTMLDataListElement),
    mapLink: ims.typedElement("map-link", HTMLAnchorElement),

    attachedFieldReportLiTemplate: ims.typedElement("attached_field_report_li_template", HTMLTemplateElement),
    attachedFieldReportAddContainer: ims.typedElement("attached_field_report_add_container", HTMLDivElement),
    attachedFieldReportAdd: ims.typedElement("attached_field_report_add", HTMLSelectElement),
    attachedFieldReports: ims.typedElement("attached_field_reports", HTMLUListElement),

    linkedIncidents: ims.typedElement("linked_incidents", HTMLElement),
    linkedIncidentAdd: ims.typedElement("linked_incident_add", HTMLInputElement),

    historyCheckbox: ims.typedElement("history_checkbox", HTMLInputElement),
    reportEntryAdd: ims.typedElement("report_entry_add", HTMLTextAreaElement),
    reportEntrySubmit: ims.typedElement("report_entry_submit", HTMLElement),
    attachFile: ims.typedElement("attach_file", HTMLInputElement),
    attachFileInput: ims.typedElement("attach_file_input", HTMLInputElement),

    incidentTypeInfoModal: ims.typedElement("incidentTypeInfoModal", HTMLDialogElement),
};

const onDutyModal = ims.dialogModal(el.onDutyModal);

initIncidentPage();

async function initIncidentPage(): Promise<void> {
    const initResult = await ims.commonPageInit();
    if (!initResult.authInfo.authenticated) {
        await ims.redirectToLogin();
        return;
    }
    if (!ims.eventAccess!.readIncidents) {
        ims.setErrorMessage(
            `You're not currently authorized to view Incidents in Event "${ims.pathIds.eventName}".`
        );
        ims.hideLoadingOverlay();
        return;
    }

    el.incidentState.addEventListener("change", editState);
    el.incidentSummary.addEventListener("change", editIncidentSummary);
    el.locationName.addEventListener("change", editLocationName);
    el.locationAddress.addEventListener("change", editLocationAddress);
    el.locationDescription.addEventListener("change", editLocationDescription);
    el.rangerAdd.addEventListener("change", addRanger);
    if (initResult.authInfo.on_duty_available && ims.eventAccess?.writeIncidents) {
        el.onDutyAdd.classList.remove("hidden");
    }
    el.onDutyAdd.addEventListener("click", showOnDutyRangers);
    el.onDutyAtNow.addEventListener("click", (): void => ims.setFlatpickrToNow(el.onDutyAt));
    el.onDutyFilter.addEventListener("input", filterOnDutyRangers);
    el.onDutyModal.addEventListener("change", pickOnDutyRanger);
    el.onDutySubmit.addEventListener("click", applyOnDutyChanges);
    el.incidentTypeAdd.addEventListener("change", addIncidentType);
    el.attachedFieldReportAdd.addEventListener("change", attachFieldReport);
    el.linkedIncidentAdd.addEventListener("change", (): Promise<void> => linkIncident(el.linkedIncidentAdd));
    ims.initReportEntryControls(attachFile);
    ims.initJunkControls("Incident", sendEdits);

    // load everything from the APIs concurrently
    await Promise.all([
        loadIncident(),
        ims.loadDayNames(),
        loadPersonnel(),
        ims.loadIncidentTypes().then(
            value=> {
                allIncidentTypes = value.types;
            },
        ),
        loadPlaces(),
        loadAllVisits(),
        loadAllFieldReports(),
    ]);

    allEvents = await initResult.eventDatas;

    ims.setupMapLink(el.mapLink, allEvents);

    ims.newFlatpickr("#started_datetime", "alt_started_datetime", setStartDatetime);
    ims.newFlatpickr(el.onDutyAt, "alt_on_duty_at", (dates: Date[]): void => {
        if (dates[0] != null) {
            loadOnDutyRangers(dates[0]);
        }
    }, false, el.onDutyModal);

    ims.disableEditing();
    displayIncident();
    if (incident == null) {
        return;
    }
    drawRangers();
    drawRangersToAdd();
    drawIncidentTypesToAdd();
    drawIncidentTypeInfo();
    drawPlacesList();
    await renderFieldReportData();

    ims.hideLoadingOverlay();

    // for a new incident, jump to summary field
    if (incident!.number == null) {
        el.incidentSummary.focus();
    }

    // Warn the user if they're about to navigate away with unsaved text.
    window.addEventListener("beforeunload", function (e: BeforeUnloadEvent): void {
        if (el.reportEntryAdd.value !== "") {
            e.preventDefault();
        }
    });

    ims.requestEventSourceLock();

    ims.newIncidentChannel().onmessage = async function (e: MessageEvent<ims.IncidentBroadcast>): Promise<void> {
        const number = e.data.incident_number;
        const eventId = e.data.event_id;
        const updateAll = e.data.update_all??false;

        if (updateAll || (eventId === ims.pathIds.eventId && number === ims.pathIds.incidentNumber)) {
            console.log("Got incident update: " + number);
            await loadAndDisplayIncident();
            await loadAllVisits();
            await loadAllFieldReports();
            await renderFieldReportData();
            remoteUpdates.announceUpdate();
        }
    };

    ims.newFieldReportChannel().onmessage = async function (e: MessageEvent<ims.FieldReportBroadcast>): Promise<void> {
        const updateAll = e.data.update_all??false;
        if (updateAll) {
            console.log("Updating all field reports");
            attachedFieldReportDetails.clear();
            await loadAllFieldReports();
            await renderFieldReportData();
            return;
        }

        const number = e.data.field_report_number;
        const eventId = e.data.event_id;
        if (eventId === ims.pathIds.eventId) {
            console.log("Got field report update: " + number);
            await loadOneFieldReport(number!);
            await renderFieldReportData();
            return;
        }
    };

    ims.newVisitChannel().onmessage = async function (e: MessageEvent<ims.VisitBroadcast>): Promise<void> {
        const updateAll = e.data.update_all??false;
        if (updateAll) {
            console.log("Updating all visits");
            attachedVisitDetails.clear();
            await loadAllVisits();
            await renderFieldReportData();
            return;
        }

        const number = e.data.visit_number;
        const eventId = e.data.event_id;
        if (eventId === ims.pathIds.eventId) {
            console.log("Got visit update: " + number);
            await loadOneVisit(number!);
            await renderFieldReportData();
            return;
        }
    }

    const incidentTypeInfoModal = ims.dialogModal(el.incidentTypeInfoModal);

    // Keyboard shortcuts
    document.addEventListener("keydown", function(e: KeyboardEvent): void {
        // No shortcuts when an input field is active
        if (ims.blockKeyboardShortcutFieldActive()) {
            return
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
        // n --> new incident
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
    el.showIncidentTypeInfo.addEventListener(
        "click",
        function (e: MouseEvent): void {
            e.preventDefault();
            incidentTypeInfoModal.show();
        },
    );

    window.addEventListener("beforeprint", (_event: Event): void => {
        drawIncidentTitle("for_print_to_pdf");
    });
    window.addEventListener("afterprint", (_event: Event): void => {
        drawIncidentTitle("for_display");
    });
}


//
// Load incident
//

async function loadIncident(): Promise<{err: string|null}> {
    let number: number|null;
    if (incident == null) {
        // First time here.  Use page JavaScript initial value.
        number = ims.pathIds.incidentNumber??null;
    } else {
        // We have an incident already.  Use that number.
        number = incident.number!;
    }

    if (number == null) {
        incident = {
            "number": null,
            "state": "new",
            "priority": 3,
            "summary": "",
        };
    } else {
        const {json, err} = await ims.fetchNoThrow<ims.Incident>(
            `${ims.urlReplace(url_incidents)}/${number}`, null);
        if (err != null) {
            ims.disableEditing();
            const message = `Failed to load Incident ${number}: ${err}`;
            console.error(message);
            ims.setErrorMessage(message);
            return {err: message};
        }
        incident = json;
    }
    return {err: null};
}

async function loadAndDisplayIncident(): Promise<void> {
    await loadIncident();
    displayIncident();
}

function displayIncident(): void {
    if (incident == null) {
        const message = "Incident failed to load";
        console.log(message);
        ims.setErrorMessage(message);
        return;
    }

    drawIncidentFields();
    ims.clearErrorMessage();

    if (ims.eventAccess?.writeIncidents) {
        ims.enableEditing();
    }

    if (ims.eventAccess?.attachFiles) {
        el.attachFile.classList.remove("hidden");
    }
}

// Do all the client-side rendering based on the state of allFieldReports.
async function renderFieldReportData(): Promise<void> {
    await Promise.all([loadAttachedFieldReports(), loadAttachedVisits()]);
    drawFieldReportsToAttach();
    drawMergedReportEntries();
    drawAttachedFieldReportsVisits();
    drawLinkedIncidents();
    drawRangers();
}


//
// Load personnel
//

let personnel: ims.PersonnelMap|null = null;

async function loadPersonnel(): Promise<void> {
    const res = await ims.fetchPersonnel();
    if (res.err != null || res.personnel == null) {
        ims.setErrorMessage(res.err??"");
    }
    personnel = res.personnel;
}

//
// Load all field reports and visits
//
// The event-wide lists are slimmed down, without report entries, and they're
// all the attach dropdown needs. The Field Reports and Visits attached to this
// Incident are fetched in full, since their entries are shown here. Those full
// copies are kept until an update to that particular record comes in, so that
// an update to the Incident doesn't refetch (and re-log a read of) each one.
//

let allFieldReports: ims.FieldReportListItem[]|null|undefined = null;
const attachedFieldReportDetails: Map<number, ims.FieldReport> = new Map();

async function loadAllFieldReports(): Promise<{err: string|null}> {
    if (allFieldReports === undefined) {
        return {err: null};
    }

    const {resp, json, err} = await ims.fetchNoThrow<ims.FieldReportListItem[]>(ims.urlReplace(url_fieldReports), null);
    if (err != null) {
        if (resp != null && resp.status === 403) {
            // We're not allowed to look these up.
            allFieldReports = undefined;
            console.error("Got a 403 looking up field reports");
            return {err: null};
        } else {
            const message = `Failed to load field reports: ${err}`;
            console.error(message);
            ims.setErrorMessage(message);
            return {err: message};
        }
    }
    // apply a descending sort based on the field report number,
    // being cautious about field report number being null
    allFieldReports = json!.toSorted((a, b) => (b.number ?? -1) - (a.number ?? -1));
    return {err: null};
}

async function loadOneFieldReport(fieldReportNumber: number): Promise<{err: string|null}> {
    if (allFieldReports === undefined) {
        return {err: null};
    }
    attachedFieldReportDetails.delete(fieldReportNumber);

    const {resp, json, err} = await ims.fetchNoThrow<ims.FieldReportListItem[]>(
        `${ims.urlReplace(url_fieldReports)}?number=${fieldReportNumber}`, null);
    if (err != null || json?.[0] == null) {
        if (resp != null && resp.status === 403) {
            // We're not allowed to see this one, so leave the list as it is.
            console.error(`Got a 403 looking up field report ${fieldReportNumber}`);
            return {err: null};
        }
        const message = `Failed to load field report ${fieldReportNumber} ${err}`;
        console.error(message);
        ims.setErrorMessage(message);
        return {err: message};
    }
    const item = json[0];

    let found = false;
    for (const i in allFieldReports!) {
        if (allFieldReports[i]!.number === item.number) {
            allFieldReports[i] = item;
            found = true;
        }
    }
    if (!found) {
        if (allFieldReports == null) {
            allFieldReports = [];
        }
        allFieldReports.push(item);
        // apply a descending sort based on the field report number,
        // being cautious about field report number being null
        allFieldReports.sort((a, b) => (b.number ?? -1) - (a.number ?? -1));
    }

    return {err: null};
}

let allVisits: ims.VisitListItem[]|null|undefined = null;
const attachedVisitDetails: Map<number, ims.Visit> = new Map();

async function loadAllVisits(): Promise<{err: string|null}> {
    if (allVisits === undefined) {
        return {err: null};
    }

    const {resp, json, err} = await ims.fetchNoThrow<ims.VisitListItem[]>(ims.urlReplace(url_visits), null);
    if (err != null) {
        if (resp != null && resp.status === 403) {
            // We're not allowed to look these up.
            allVisits = undefined;
            console.error("Got a 403 looking up visits");
            return {err: null};
        } else {
            const message = `Failed to load visits: ${err}`;
            console.error(message);
            ims.setErrorMessage(message);
            return {err: message};
        }
    }
    // apply a descending sort based on the visit number,
    // being cautious about visit number being null
    allVisits = json!.toSorted((a, b) => (b.number ?? -1) - (a.number ?? -1));
    return {err: null};
}

async function loadOneVisit(visitNumber: number): Promise<{err: string|null}> {
    if (allVisits === undefined) {
        return {err: null};
    }
    attachedVisitDetails.delete(visitNumber);

    const {resp, json, err} = await ims.fetchNoThrow<ims.VisitListItem[]>(
        `${ims.urlReplace(url_visits)}?number=${visitNumber}`, null);
    if (err != null || json?.[0] == null) {
        if (resp != null && resp.status === 403) {
            // We're not allowed to see this one, so leave the list as it is.
            console.error(`Got a 403 looking up visit ${visitNumber}`);
            return {err: null};
        }
        const message = `Failed to load visit ${visitNumber} ${err}`;
        console.error(message);
        ims.setErrorMessage(message);
        return {err: message};
    }
    const item = json[0];

    let found = false;
    for (const i in allVisits!) {
        if (allVisits[i]!.number === item.number) {
            allVisits[i] = item;
            found = true;
        }
    }
    if (!found) {
        if (allVisits == null) {
            allVisits = [];
        }
        allVisits.push(item);
        // apply a descending sort based on the visit number,
        // being cautious about visit number being null
        allVisits.sort((a, b) => (b.number ?? -1) - (a.number ?? -1));
    }

    return {err: null};
}



//
// Load attached field reports and visits
//

let attachedFieldReports: ims.FieldReport[]|null = null;

async function loadAttachedFieldReports(): Promise<void> {
    if (ims.pathIds.incidentNumber == null) {
        return;
    }
    const numbers: number[] = [];
    for (const fr of allFieldReports??[]) {
        if (fr.incident === ims.pathIds.incidentNumber && fr.number != null) {
            numbers.push(fr.number);
        }
    }
    const reports = await Promise.all(numbers.map(async (number: number): Promise<ims.FieldReport|null> => {
        const cached = attachedFieldReportDetails.get(number);
        if (cached != null) {
            return cached;
        }
        const {json, err} = await ims.fetchNoThrow<ims.FieldReport>(
            ims.urlReplace(url_fieldReport).replace("<field_report_number>", number.toString()), null);
        if (err != null || json == null) {
            console.error(`Failed to load attached field report ${number}: ${err}`);
            return null;
        }
        attachedFieldReportDetails.set(number, json);
        return json;
    }));
    attachedFieldReports = reports.filter((fr): fr is ims.FieldReport => fr != null);
}

let attachedVisits: ims.Visit[]|null = null;

async function loadAttachedVisits(): Promise<void> {
    if (ims.pathIds.incidentNumber == null) {
        return;
    }
    const numbers: number[] = [];
    for (const v of allVisits??[]) {
        if (v.incident === ims.pathIds.incidentNumber && v.number != null) {
            numbers.push(v.number);
        }
    }
    const visits = await Promise.all(numbers.map(async (number: number): Promise<ims.Visit|null> => {
        const cached = attachedVisitDetails.get(number);
        if (cached != null) {
            return cached;
        }
        const {json, err} = await ims.fetchNoThrow<ims.Visit>(
            ims.urlReplace(url_visitNumber).replace("<visit_number>", number.toString()), null);
        if (err != null || json == null) {
            console.error(`Failed to load attached visit ${number}: ${err}`);
            return null;
        }
        attachedVisitDetails.set(number, json);
        return json;
    }));
    attachedVisits = visits.filter((v): v is ims.Visit => v != null);
}


//
// Draw all fields
//

function drawIncidentFields() {
    drawIncidentTitle("for_display");
    drawIncidentNumber();
    ims.drawJunk(incident!.number, incident!.junk);
    drawState();
    drawStarted();
    drawPriority();
    drawIncidentSummary();
    drawRangers();
    drawIncidentTypes();
    drawLocationName();
    drawLocationAddress();
    drawLocationDescription();
    ims.toggleShowHistory();
    drawMergedReportEntries();

    el.reportEntryAdd.addEventListener("input", ims.reportEntryEdited);
}


//
// Populate page title
//

function drawIncidentTitle(mode: "for_display"|"for_print_to_pdf"): void {
    let newTitle: string = "";
    if (mode === "for_print_to_pdf" && incident?.number) {
        const fsSafeDescription: string = ims.summarizeIncidentOrFR(incident)
            .replaceAll("#", "-")
            .replaceAll("\n", "-")
            .replaceAll(" ", "-")
            .replaceAll(":", "-")
            .replaceAll(";", "-")
            .replaceAll("!", "-")
            .replaceAll("$", "")
            .replace(/^-+/, "")
            .replace(/-+$/, "");
        newTitle = `IMS-${ims.pathIds.eventName}-${incident.number}_${fsSafeDescription}`
    } else {
        const eventSuffix: string = ims.pathIds.eventName != null ? ` | ${ims.pathIds.eventName}` : "";
        newTitle = `${ims.incidentAsString(incident!)}${eventSuffix}`;
    }
    document.title = newTitle;
}


//
// Populate incident number
//

function drawIncidentNumber(): void {
    const number: number|string = incident!.number??"(new)";
    el.incidentNumber.value = number.toString();
}


//
// Populate incident state
//

function drawState(): void {
    // Don't overwrite a selection the user is making right now.
    if (ims.hasUncommittedInput(el.incidentState)) {
        return;
    }
    ims.selectOptionWithValue(
        el.incidentState,
        ims.stateForIncident(incident!)
    );
}


//
// Populate started datetime
//

function drawStarted(): void {
    const date: string|null = incident!.started??null;
    if (date == null) {
        return;
    }
    const dateNum: number = Date.parse(date);
    const dateDate: Date = new Date(dateNum);
    if (!ims.setFlatpickrDate(el.startedDatetime, date)) {
        return;
    }
    el.startedDatetime._flatpickr.altInput!.title = ims.longFormatDateWithDayName(dateDate);
}

//
// Populate incident priority
//

function drawPriority(): void {
    const priorityElement = document.getElementById("incident_priority");
    // priority is currently hidden from the incident page, so we should expect this early return
    if (priorityElement == null) {
        return;
    }
    // Don't overwrite a selection the user is making right now.
    if (ims.hasUncommittedInput(priorityElement)) {
        return;
    }
    ims.selectOptionWithValue(
        priorityElement as HTMLSelectElement,
        (incident!.priority??"").toString(),
    )
}


//
// Populate incident summary
//

function drawIncidentSummary(): void {
    el.incidentSummary.placeholder = "One-line summary of incident";
    if (incident!.summary) {
        ims.setInputValue(el.incidentSummary, incident!.summary);
        el.incidentSummary.placeholder = "";
        return;
    }

    ims.setInputValue(el.incidentSummary, ims.summarizeIncidentOrFR(incident!));
}


//
// Populate Rangers list
//

function drawRangers() {
    const rangers: ims.IncidentRanger[] = incident?.rangers??[];
    rangers.sort((a: ims.IncidentRanger, b: ims.IncidentRanger) => (a.handle??"").localeCompare(b.handle??""));

    el.rangersList.querySelectorAll("li").forEach((li: HTMLElement) => {li.remove()});

    for (const ranger of rangers) {
        if (!ranger.handle) {
            continue;
        }
        const handle = ranger.handle;

        const rangerFragment = el.rangersLiTemplate.content.cloneNode(true) as DocumentFragment;
        const rangerLi = rangerFragment.querySelector("li")!;
        rangerLi.classList.remove("hidden");
        rangerLi.dataset["rangerHandle"] = handle;

        drawRangerName(rangerLi.querySelector("span")!, handle);
        const roleInput = rangerLi.querySelector("input")!;
        roleInput.ariaLabel = `Ranger role for ${handle}`;
        if (ranger.role) {
            roleInput.value = ranger.role;
        }
        roleInput.addEventListener("change", (): Promise<void> => setRangerRole(roleInput));
        const removeButton = rangerLi.querySelector("button")!;
        removeButton.ariaLabel = `Remove Ranger ${handle}`;
        removeButton.addEventListener("click", (): Promise<void> => removeRanger(removeButton));

        el.rangersList.append(rangerFragment);
    }

    // The Rangers on attached Visits are listed after the Incident's own, and
    // can only be changed on the Visit. A Ranger on both is listed twice.
    for (const ranger of visitRangers()) {
        const fragment = el.visitRangersLiTemplate.content.cloneNode(true) as DocumentFragment;
        const li = fragment.querySelector("li")!;
        li.classList.remove("hidden");
        li.dataset["visitRangerHandle"] = ranger.handle;
        drawRangerName(li.querySelector(".visit-ranger-handle")!, ranger.handle);
        li.querySelector(".visit-ranger-role")!.textContent = ranger.role;
        const visitLink = li.querySelector<HTMLAnchorElement>(".visit-ranger-visit")!;
        visitLink.textContent = `from VS #${ranger.visit}`;
        visitLink.href = `${ims.urlReplace(url_viewVisits)}/${ranger.visit}`;
        li.title = `On VS #${ranger.visit}. This is read-only here; change it on the Visit.`;
        el.rangersList.append(fragment);
    }
}

function drawRangerName(span: HTMLElement, handle: string): void {
    const person = personnel?.[handle];
    if (person == null) {
        span.textContent = handle;
        return;
    }
    const rangerLink = span.querySelector("a")!;
    rangerLink.textContent = person.handle;
    if (person.directory_id != null) {
        rangerLink.href = `${ims.clubhouseURL()}/person/${person.directory_id}`;
        rangerLink.target = "_blank";
    }
}

interface VisitRangerOnIncident {
    handle: string;
    role: string;
    visit: number;
}

// The Rangers on this Incident's attached, non-junk Visits, by handle and then
// by Visit.
function visitRangers(): VisitRangerOnIncident[] {
    const rangers: VisitRangerOnIncident[] = [];
    for (const visit of attachedVisits??[]) {
        if (visit.junk || visit.number == null) {
            continue;
        }
        for (const ranger of visit.rangers??[]) {
            if (ranger.handle) {
                rangers.push({handle: ranger.handle, role: ranger.role??"", visit: visit.number});
            }
        }
    }
    return rangers.sort((a, b): number => a.handle.localeCompare(b.handle) || a.visit - b.visit);
}


function drawRangersToAdd(): void {
    const handles: string[] = [];
    for (const handle in personnel) {
        handles.push(handle);
    }
    handles.sort((a: string, b: string) => a.localeCompare(b));

    el.rangerHandles.replaceChildren();
    el.rangerHandles.append(document.createElement("option"));

    if (personnel != null) {
        for (const handle of handles) {
            const ranger = personnel[handle];
            if (ranger === undefined) {
                console.error(`no record for personnel with handle ${handle}`);
                continue;
            }

            const option: HTMLOptionElement = document.createElement("option");
            option.value = handle;
            option.text = ranger.handle;

            el.rangerHandles.append(option);
        }
    }
}


//
// Populate incident types list
//

function drawIncidentTypes() {
    el.incidentTypesList.querySelectorAll("li").forEach((li: HTMLElement) => {li.remove()});

    for (const validType of allIncidentTypes) {
        if ((incident!.incident_type_ids??[]).includes(validType.id??-1)) {
            const fragment = el.incidentTypesLiTemplate.content.cloneNode(true) as DocumentFragment;
            const item = fragment.querySelector("li")!;
            item.classList.remove("hidden");
            item.title = validType.description??"";
            const typeSpan = document.createElement("span");
            typeSpan.textContent = validType.name??"";
            item.append(typeSpan);
            item.dataset["incidentTypeId"] = (validType.id??-1).toString();
            const removeButton = item.querySelector("button")!;
            removeButton.ariaLabel = `Remove Incident Type ${validType.name??""}`;
            removeButton.addEventListener("click", (): Promise<void> => removeIncidentType(removeButton));
            el.incidentTypesList.append(fragment);
        }
    }
}


function drawIncidentTypesToAdd() {
    el.incidentTypes.replaceChildren();
    el.incidentTypes.append(document.createElement("option"));
    for (const incidentType of allIncidentTypes) {
        if (incidentType.hidden || !incidentType.name) {
            continue;
        }
        const option: HTMLOptionElement = document.createElement("option");
        option.value = incidentType.name;
        el.incidentTypes.append(option);
    }
}

function drawIncidentTypeInfo(): void {
    for (const incidentType of allIncidentTypes) {
        if (incidentType.hidden) {
            continue;
        }
        const frag = el.incidentTypeInfoTemplate.content.cloneNode(true) as DocumentFragment;
        frag.querySelector(".type-name")!.textContent = incidentType.name??"";
        frag.querySelector(".type-description")!.textContent = incidentType.description??"";
        el.incidentTypeInfo.append(frag);
    }
}


//
// Populate location
//

function drawLocationName() {
    if (incident?.location) {
        ims.setInputValue(el.locationName, incident.location?.name??"");
    }
}

async function loadPlaces(): Promise<void> {
    const {json, err} = await ims.fetchNoThrow<ims.Places>(
       `${ims.urlReplace(url_places)}?exclude_external_data=true`,
        null,
    );
    if (err != null || json == null) {
        const message = `Failed to load places: ${err}`;
        console.error(message);
        ims.setErrorMessage(message);
        return;
    }
    places = json;
}

function drawPlacesList(): void {
    el.placesList.replaceChildren();
    el.placesList.append(document.createElement("option"));

    const newOptions: HTMLOptionElement[] = [];
    for (const d of places.art??[]) {
        const option: HTMLOptionElement = document.createElement("option");
        option.value = `${d.name} (Art) (${d.location_string || '??'})`;
        option.dataset["name"] = d.name??"";
        option.dataset["address"] = d.location_string??"";
        option.dataset["type"] = "Art";
        newOptions.push(option);
    }
    for (const d of places.camp??[]) {
        const option: HTMLOptionElement = document.createElement("option");
        option.value = `${d.name} (${d.location_string || '??'})`;
        option.dataset["name"] = d.name??"";
        option.dataset["address"] = d.location_string??"";
        option.dataset["type"] = "Camp";
        newOptions.push(option);
    }
    for (const d of places.mv??[]) {
        const option: HTMLOptionElement = document.createElement("option");
        option.value = `${d.name} (MV)`;
        option.dataset["name"] = d.name??"";
        option.dataset["type"] = "MV";
        newOptions.push(option);
    }
    for (const d of places.other??[]) {
        const option: HTMLOptionElement = document.createElement("option");
        option.value = `${d.name} (${d.location_string || '??'})`;
        option.dataset["name"] = d.name??"";
        option.dataset["address"] = d.location_string??"";
        option.dataset["type"] = "Other";
        newOptions.push(option);
    }
    newOptions.sort((a: HTMLOptionElement, b: HTMLOptionElement): number => a.value.localeCompare(b.value));
    el.placesList.append(...newOptions);
}

function drawLocationAddress() {
    if (!incident || !incident.location) {
        ims.setInputValue(el.locationAddress, "");
        return;
    }
    ims.setInputValue(el.locationAddress, incident.location.address??"");
}

function drawLocationDescription() {
    if (incident!.location) {
        ims.setInputValue(el.locationDescription, incident!.location?.description??"");
    }
}


//
// Draw report entries
//

function drawMergedReportEntries(): void {
    const entries: ims.ReportEntry[] = (incident!.report_entries??[]).slice()

    for (const report of (attachedFieldReports??[])) {
        for (const entry of report.report_entries??[]) {
            entry.frNum = report.number??null;
            entries.push(entry);
        }
    }

    for (const visit of (attachedVisits??[])) {
        for (const entry of visit.report_entries??[]) {
            entry.visitNum = visit.number??null;
            entries.push(entry);
        }
    }

    entries.sort(ims.compareReportEntries);

    ims.drawReportEntries(entries);
}

function drawAttachedFieldReportsVisits() {
    el.attachedFieldReports.querySelectorAll("li").forEach((li: HTMLElement) => {li.remove()});

    const reports = attachedFieldReports??[];
    const visits = attachedVisits??[];

    el.attachedFieldReports.replaceChildren();

    for (const report of reports) {
        const fragment = el.attachedFieldReportLiTemplate.content.cloneNode(true) as DocumentFragment;
        const item = fragment.querySelector("li")!;

        const link: HTMLAnchorElement = document.createElement("a");
        link.href = `${ims.urlReplace(url_viewFieldReports)}/${report.number}`;
        link.innerText = ims.fieldReportAsString(report);

        item.classList.remove("hidden");
        if (report.junk) {
            item.append(ims.junkBadge());
        }
        item.append(link);
        item.dataset["frNumber"] = report.number!.toString();
        const detachButton = item.querySelector("button")!;
        detachButton.ariaLabel = `Detach Field Report #${report.number}`;
        detachButton.addEventListener("click", (): Promise<void> => detachFieldReport(detachButton));

        el.attachedFieldReports.append(item);
    }
    for (const visit of visits) {
        const fragment = el.attachedFieldReportLiTemplate.content.cloneNode(true) as DocumentFragment;
        const item = fragment.querySelector("li")!;

        const link: HTMLAnchorElement = document.createElement("a");
        link.href = `${ims.urlReplace(url_viewVisits)}/${visit.number}`;
        link.innerText = ims.visitAsString(visit);

        item.classList.remove("hidden");
        if (visit.junk) {
            item.append(ims.junkBadge());
        }
        item.append(link);
        item.dataset["visitNumber"] = visit.number!.toString();
        const detachButton = item.querySelector("button")!;
        detachButton.ariaLabel = `Detach Visit #${visit.number}`;
        detachButton.addEventListener("click", (): Promise<void> => detachFieldReport(detachButton));

        el.attachedFieldReports.append(item);
    }
}

let _linkedIncidentsItem: HTMLElement|null = null;

function drawLinkedIncidents(): void {
    if (_linkedIncidentsItem == null) {
        const elements = el.linkedIncidents.getElementsByClassName("list-group-item");
        if (elements.length === 0) {
            console.error("found no linkedIncidents");
            return;
        }
        _linkedIncidentsItem = elements[0] as HTMLElement;
    }

    const linkedIncidents = incident!.linked_incidents??[];
    linkedIncidents.sort(function (a: ims.LinkedIncident, b: ims.LinkedIncident): number {
        if ((b.event_name??"") === (a.event_name??"")) {
            return (a.number || 0) - (b.number || 0);
        }
        return (a.event_name??"").localeCompare(b.event_name??"");
    });

    el.linkedIncidents.replaceChildren();

    for (const linked of linkedIncidents) {
        const link: HTMLAnchorElement = document.createElement("a");

        link.href = url_viewIncidentNumber
            .replace("<event_id>", linked.event_name??"")
            .replace("<number>", linked.number?.toString()??"");

        let summary: string = ""
        if (linked.summary) {
            summary = `: ${linked.summary}`;
        }

        link.innerText = `IMS ${linked.event_name??""} #${linked.number}${summary}`;

        const item = _linkedIncidentsItem.cloneNode(true) as HTMLElement;
        item.classList.remove("hidden");
        item.append(link);
        item.dataset["eventId"] = linked.event_id?.toString();
        item.dataset["eventName"] = linked.event_name?.toString();
        item.dataset["incidentNumber"] = linked.number?.toString();
        const unlinkButton = item.querySelector("button")!;
        unlinkButton.ariaLabel = `Unlink Incident ${linked.event_name??""} #${linked.number}`;
        unlinkButton.addEventListener("click", (): Promise<void> => unlinkIncident(unlinkButton));

        el.linkedIncidents.append(item);
    }
}


function drawFieldReportsToAttach() {
    el.attachedFieldReportAdd.replaceChildren();
    el.attachedFieldReportAdd.append(document.createElement("option"));

    const unattachedGroup: HTMLOptGroupElement = document.createElement("optgroup");
    unattachedGroup.label = "Unattached to any incident";
    el.attachedFieldReportAdd.append(unattachedGroup);
    for (const report of allFieldReports??[]) {
        // Skip field reports that *are* attached to an incident
        if (report.incident != null || report.junk) {
            continue;
        }
        const option: HTMLOptionElement = document.createElement("option");
        option.value = `FR#${report.number!.toString()}`;
        option.text = ims.fieldReportAsString(report);
        el.attachedFieldReportAdd.append(option);
    }
    for (const visit of allVisits??[]) {
        // Skip visits that *are* attached to an incident
        if (visit.incident != null || visit.junk) {
            continue;
        }
        const option: HTMLOptionElement = document.createElement("option");
        option.value = `VS#${visit.number!.toString()}`;
        option.text = ims.visitAsString(visit);
        el.attachedFieldReportAdd.append(option);
    }
    const attachedGroup: HTMLOptGroupElement = document.createElement("optgroup");
    attachedGroup.label = "Attached to another incident";
    el.attachedFieldReportAdd.append(attachedGroup);
    for (const report of allFieldReports??[]) {
        // Skip field reports that *are not* attached to an incident
        if (report.incident == null || report.junk) {
            continue;
        }
        // Skip field reports that are already attached this incident
        if (report.incident === ims.pathIds.incidentNumber) {
            continue;
        }
        const option: HTMLOptionElement = document.createElement("option");
        option.value = `FR#${report.number!.toString()}`;
        option.text = ims.fieldReportAsString(report);
        el.attachedFieldReportAdd.append(option);
    }
    for (const visit of allVisits??[]) {
        // Skip visits that *are not* attached to an incident
        if (visit.incident == null || visit.junk) {
            continue;
        }
        // Skip visits that are already attached this incident
        if (visit.incident === ims.pathIds.incidentNumber) {
            continue;
        }
        const option: HTMLOptionElement = document.createElement("option");
        option.value = `VS#${visit.number!.toString()}`;
        option.text = ims.visitAsString(visit);
        el.attachedFieldReportAdd.append(option);
    }
    el.attachedFieldReportAdd.append(document.createElement("optgroup"));

    el.attachedFieldReportAddContainer.classList.remove("hidden");
}


//
// Editing
//

// Sequences every mutation this page makes — field edits, roster changes, type
// and link changes — so that their redraws don't race one another.
const chainMutation = ims.newMutationChain(remoteUpdates.noteLocalEdit);

function sendEdits(edits: ims.Incident): Promise<{err:string|null}> {
    return chainMutation((): Promise<{err:string|null}> => sendEditsNow(edits));
}

async function sendEditsNow(edits: ims.Incident): Promise<{err:string|null}> {
    const number = incident!.number;
    let url = ims.urlReplace(url_incidents);

    if (number == null) {
        // We're creating a new incident.
        // required fields are ["state", "priority"];
        if (edits.state == null) {
            edits.state = incident!.state??null;
        }
        if (edits.priority == null) {
            edits.priority = incident!.priority??null;
        }
    } else {
        // We're editing an existing incident.
        edits.number = number;
        url += `/${number}`;
    }

    const {resp, err} = await ims.fetchNoThrow(url, {
        body: JSON.stringify(edits),
    });

    if (err != null) {
        const message = `Failed to apply edit: ${err}`;
        await loadAndDisplayIncident();
        ims.setErrorMessage(message);
        return {err: message};
    }

    if (number == null && resp != null) {
        // We created a new incident.
        // We need to find out the created incident number so that future
        // edits don't keep creating new resources.

        let newNumber: string|number|null = resp.headers.get("IMS-Incident-Number");
        // Check that we got a value back
        if (newNumber == null) {
            const msg = "No IMS-Incident-Number header provided.";
            ims.setErrorMessage(msg);
            return {err: msg};
        }

        newNumber = ims.parseInt10(newNumber);
        // Check that the value we got back is valid
        if (newNumber == null) {
            const msg = "Non-integer IMS-Incident-Number header provided:" + newNumber;
            ims.setErrorMessage(msg);
            return {err: msg};
        }

        // Store the new number in our incident object
        ims.pathIds.incidentNumber = incident!.number = newNumber;

        // Update browser history to update URL
        drawIncidentTitle("for_display");
        window.history.pushState(
            null, document.title, `${ims.urlReplace(url_viewIncidents)}/${newNumber}`
        );

        // Fetch auth info again with the newly updated URL, just to update
        // the action log.
        await ims.getAuthInfo();
    }

    await loadAndDisplayIncident();
    return {err: null};
}
ims.setSendEdits(sendEdits);

export async function editState(): Promise<void> {
    if (el.incidentState.value === "closed" && !incident!.junk && (incident!.incident_type_ids??[]).length === 0) {
        await ims.alertDialog(
            "Closing out this incident?\n"+
            "Please add an incident type!\n\n" +
            "Special cases:\n" +
            "    Admin: for administrative information, i.e. not Incidents at all\n" +
            "    For an erroneously-created or duplicate Incident, use Mark as Junk instead\n\n" +
            "See the Incident Types help link for more details.\n"
        );
    }

    await ims.editFromElement(el.incidentState, "state");
}

async function setStartDatetime(selectedDates: Date[], _dateStr: string, sender: ims.Flatpickr): Promise<void> {
    const prevDate = new Date(incident?.started??0);
    const newDate = selectedDates[0];
    if (!newDate || newDate.getTime() === prevDate.getTime()) {
        // nothing to do
        return;
    }

    await ims.editFromElement(sender.altInput!, "started", (_: string|null):string=> {
        return newDate.toISOString();
    });
}

export async function editIncidentSummary(): Promise<void> {
    await ims.editFromElement(el.incidentSummary, "summary");
}


export async function editLocationName(): Promise<void> {
    // Only the places list: the page's other options (states, Ranger handles,
    // incident types) aren't places, even when a location is named like one.
    const place = el.placesList.querySelector<HTMLOptionElement>(`option[value='${CSS.escape(el.locationName.value)}']`);
    if (place) {
        return await setLocationFromPlace(place);
    }
    await ims.editFromElement(el.locationName, "location.name");
}

async function setLocationFromPlace(knownLoc: HTMLOptionElement): Promise<void> {
    let nameSuffix: string = "";
    switch (knownLoc.dataset["type"]) {
        case "Art":
            nameSuffix = " (Art)";
            break;
        case "MV":
            nameSuffix = " (MV)";
            break;
        case "Camp":
        case "Other":
        default:
            break;
    }

    const edits: ims.Incident = {};
    edits.location = {};
    if (knownLoc.dataset["name"]) {
        edits.location.name = (knownLoc.dataset["name"] + nameSuffix).trim();
    }
    if (knownLoc.dataset["address"]) {
        edits.location.address = knownLoc.dataset["address"].trim();
    }
    // Blur the field, so that the subsequent data refresh will be allowed to update
    // the data (i.e. to trim off the address). When the field is focused, we don't
    // permit updating the value, so we wouldn't trim the address.
    el.locationName.blur();
    const {err} = await sendEdits!(edits);
    if (err != null) {
        ims.controlHasError(el.locationName);
    } else {
        ims.controlHasSuccess(el.locationName);
        if (edits.location.address) {
            ims.controlHasSuccess(el.locationAddress);
        }
    }
}

export async function editLocationAddress(): Promise<void> {
    // Blur the field first, so the refresh after the edit is allowed to
    // rewrite it with the server's normalized address (e.g. "7+e" becomes
    // "7:00 & E"). A focused field with uncommitted input isn't updated.
    el.locationAddress.blur();
    await ims.editFromElement(el.locationAddress, "location.address");
}

async function editLocationDescription(): Promise<void> {
    await ims.editFromElement(el.locationDescription, "location.description");
}

export async function removeRanger(sender: HTMLElement): Promise<void> {
    const parent = sender.parentElement as HTMLElement;
    const rangerHandle = parent.dataset["rangerHandle"];
    if (!rangerHandle) {
        return;
    }

    const button = sender as HTMLButtonElement;
    button.disabled = true;
    try {
        await chainMutation(async (): Promise<void> => {
            const url = (
                ims.urlReplace(url_incidentRanger)
                    .replace("<incident_number>", ims.pathIds.incidentNumber!.toString())
                    .replace("<ranger_name>", encodeURIComponent(rangerHandle))
            );
            const {err} = await ims.fetchNoThrow(url, {
                method: "DELETE",
            });
            if (err != null) {
                ims.setErrorMessage(`Failed to remove Ranger: ${err}`);
            }
        });
    } finally {
        // On success the list is redrawn and this button is gone.
        button.disabled = false;
    }
}

export async function setRangerRole(sender: HTMLInputElement): Promise<void> {
    const handle = sender.closest("li")?.dataset["rangerHandle"];
    if (!handle) {
        console.log("no Ranger handle for element");
        return;
    }

    await chainMutation(async (): Promise<void> => {
        const url = (
            ims.urlReplace(url_incidentRanger)
                .replace("<incident_number>", ims.pathIds.incidentNumber!.toString())
                .replace("<ranger_name>", encodeURIComponent(handle))
        );
        const {err} = await ims.fetchNoThrow(url, {
            body: JSON.stringify({
                handle: handle,
                role: sender.value,
            }),
        });
        if (err !== null) {
            ims.controlHasError(sender);
            return;
        }
        ims.controlHasSuccess(sender);
    });
}


// Removing a type says "detach this one type", rather than sending the type list
// this page last drew minus the one clicked. A recomputed list would be stale
// the moment anything else changed the types — including a second X click that
// hasn't redrawn yet, whose list would put the first click's type back.
export async function removeIncidentType(sender: HTMLElement): Promise<void> {
    const parent = sender.parentElement as HTMLElement;
    const incidentTypeId = ims.parseInt10(parent.dataset["incidentTypeId"]);
    if (incidentTypeId == null) {
        return;
    }
    const button = sender as HTMLButtonElement;
    button.disabled = true;
    try {
        await chainMutation((): Promise<string|null> => detachIncidentType(incidentTypeId));
    } finally {
        // On success the list has been redrawn and this button is gone, so this
        // only matters for the error case.
        button.disabled = false;
    }
}

async function detachIncidentType(incidentTypeId: number): Promise<string|null> {
    const url = (
        ims.urlReplace(url_incidentIncidentType)
            .replace("<incident_number>", ims.pathIds.incidentNumber!.toString())
            .replace("<incident_type_id>", incidentTypeId.toString())
    );
    const {err} = await ims.fetchNoThrow(url, {
        method: "DELETE",
    });
    if (err != null) {
        const message = `Failed to remove incident type: ${err}`;
        await loadAndDisplayIncident();
        ims.setErrorMessage(message);
        return message;
    }
    await loadAndDisplayIncident();
    return null;
}

async function attachIncidentType(incidentTypeId: number): Promise<string|null> {
    const url = (
        ims.urlReplace(url_incidentIncidentType)
            .replace("<incident_number>", ims.pathIds.incidentNumber!.toString())
            .replace("<incident_type_id>", incidentTypeId.toString())
    );
    const {err} = await ims.fetchNoThrow(url, {
        body: JSON.stringify({}),
    });
    if (err != null) {
        const message = `Failed to add incident type: ${err}`;
        await loadAndDisplayIncident();
        ims.setErrorMessage(message);
        return message;
    }
    await loadAndDisplayIncident();
    return null;
}

function normalize(str: string): string {
    return str.toLowerCase().trim();
}

export async function addRanger(): Promise<void> {
    let handle: string = el.rangerAdd.value;

    // make a copy of the rangers
    const rangers = (incident!.rangers??[]).slice();
    const handles = rangers.map(r=>r.handle).filter(handle => handle != null);

    // fuzzy-match on handle, to allow case insensitivity and
    // leading/trailing whitespace.
    if (!(handle in (personnel??[]))) {
        const normalized = normalize(handle);
        for (const validHandle in personnel) {
            if (normalized === normalize(validHandle)) {
                handle = validHandle;
                break;
            }
        }
    }
    if (!(handle in (personnel??[]))) {
        // Not a valid handle
        el.rangerAdd.value = "";
        return;
    }

    if (handles.includes(handle)) {
        // Already in the list, so... move along.
        el.rangerAdd.value = "";
        return;
    }

    rangers.push({handle: handle});

    el.rangerAdd.disabled = true;

    if (ims.pathIds.incidentNumber == null) {
        // Incident doesn't exist yet. Create it first.
        const {err} = await sendEdits({});
        if (err != null) {
            return;
        }
    }

    const err = await chainMutation(async (): Promise<string|null> => {
        const url = (
            ims.urlReplace(url_incidentRanger)
                .replace("<incident_number>", ims.pathIds.incidentNumber!.toString())
                .replace("<ranger_name>", encodeURIComponent(handle))
        );
        const {err} = await ims.fetchNoThrow(url, {
            body: JSON.stringify({
                handle: handle,
            }),
        });
        if (err !== null) {
            return err;
        }
        return null;
    });
    if (err !== null) {
        ims.controlHasError(el.rangerAdd);
        el.rangerAdd.value = "";
        el.rangerAdd.disabled = false;
        return;
    }
    el.rangerAdd.value = "";
    el.rangerAdd.disabled = false;
    ims.controlHasSuccess(el.rangerAdd);
    el.rangerAdd.focus();
}


//
// Add and remove Rangers by who was on duty
//

// What the user has checked or unchecked in the on-duty dialog, by handle. It
// outlives a change of the as-of time, so a Ranger on duty at both times keeps
// their choice.
const onDutyChoices: Map<string, boolean> = new Map();

// Counts the dialog's loads, so that a slow response for an earlier as-of time
// can't replace a later one's.
let onDutyLoads = 0;

export async function showOnDutyRangers(): Promise<void> {
    onDutyChoices.clear();
    el.onDutyFilter.value = "";
    const at = incident?.started ? new Date(incident.started) : new Date();
    const fp = el.onDutyAt._flatpickr;
    fp.setDate(ims.toPickerDate(at), false, fp.config.altFormat!);
    onDutyModal.show();
    await loadOnDutyRangers(at);
    el.onDutyFilter.focus();
}

async function loadOnDutyRangers(at: Date): Promise<void> {
    const load = ++onDutyLoads;
    // Clubhouse reads these as wall-clock times in the event's zone, which is IMS's zone.
    const clubhouseAt = `${ims.dateISO(at)} ${ims.timeHHMM(at)}`;
    const onDutyParams = new URLSearchParams({duty_date: clubhouseAt});
    el.onDutyLink.href = `${ims.clubhouseURL()}/timesheets/on-duty?${onDutyParams.toString()}`;
    const cruiseParams = new URLSearchParams({date: clubhouseAt});
    el.cruiseDirectionLink.href =
        `${ims.clubhouseURL()}/shift-operations/cruise-direction?${cruiseParams.toString()}`;
    clearOnDutyLists();
    setOnDutyMessage("Loading\u2026");
    updateOnDutySubmit();

    const url = `${ims.urlReplace(url_onDuty)}?at=${encodeURIComponent(at.toISOString())}`;
    const {json, err} = await ims.fetchNoThrow<ims.OnDutyRanger[]>(url, null);
    if (load !== onDutyLoads) {
        return;
    }
    if (err != null || json == null) {
        setOnDutyMessage(`Failed to load on-duty Rangers: ${err}`);
        return;
    }
    drawOnDutyRangers(json);
}

function clearOnDutyLists(): void {
    // The row template lives in the first list, so only its rows go.
    el.onDutyList.querySelectorAll("li").forEach((li: HTMLElement): void => {li.remove()});
    el.onDutyOtherList.replaceChildren();
    el.onDutyOtherHeading.classList.add("hidden");
}

function attachedRangerRoles(): Map<string, string> {
    const roles: Map<string, string> = new Map();
    for (const ranger of incident?.rangers??[]) {
        if (ranger.handle) {
            roles.set(ranger.handle, ranger.role??"");
        }
    }
    return roles;
}

// A dialog row. An on-duty Ranger's detail is their position, and an attached
// Ranger who wasn't on duty shows their role instead. A Ranger in a pod is
// listed under its group row.
function onDutyRow(
    handle: string, detail: string, attached: boolean, position: string|null, pod: ims.OnDutyPod|null,
): DocumentFragment {
    const fragment = el.onDutyLiTemplate.content.cloneNode(true) as DocumentFragment;
    const li = fragment.querySelector("li")!;
    li.dataset["handle"] = handle;
    li.dataset["detail"] = detail;
    if (position != null) {
        li.dataset["position"] = position;
    }
    if (attached) {
        li.dataset["attached"] = "true";
    }
    if (pod != null) {
        li.dataset["group"] = String(pod.id);
        li.dataset["groupLabel"] = podLabel(pod);
        li.classList.add("ps-4");
    }
    li.querySelector("input")!.checked = onDutyChoices.get(handle) ?? attached;
    li.querySelector(".on-duty-handle")!.textContent = attached ? `${handle} (on Incident)` : handle;
    li.querySelector(".on-duty-position")!.textContent = detail;
    return fragment;
}

// A heading row for a pod, whose checkbox checks or unchecks all its members,
// or for the Rangers in no pod, which has no checkbox.
function onDutyGroupRow(label: string, pod: ims.OnDutyPod|null): DocumentFragment {
    const fragment = el.onDutyGroupTemplate.content.cloneNode(true) as DocumentFragment;
    const li = fragment.querySelector("li")!;
    li.querySelector(".on-duty-group-label")!.textContent = label;
    if (pod != null) {
        li.dataset["groupHeader"] = String(pod.id);
    } else {
        li.dataset["groupHeader"] = "";
        li.querySelector("input")!.remove();
    }
    return fragment;
}

const podTypeNames: Record<string, string> = {
    alpha: "Alpha",
    mentor: "Mentor",
    mitten: "Mitten",
    shift: "Shift",
};

const podTransportNames: Record<string, string> = {
    foot: "on foot",
    bicycle: "bicycle",
    vehicle: "vehicle",
};

function podLabel(pod: ims.OnDutyPod): string {
    const parts = [
        podTypeNames[pod.type] ?? pod.type,
        podTransportNames[pod.transport] ?? pod.transport,
    ];
    if (pod.location) {
        parts.push(pod.location);
    }
    return parts.join(" \u00b7 ");
}

function drawOnDutyRangers(onDuty: ims.OnDutyRanger[]): void {
    // Sort Rangers by position then by handle, using case insensitivity.
    onDuty.sort((a, b) => {
        if (a.position !== b.position) {
            return a.position.localeCompare(b.position);
        }
        return a.handle.localeCompare(b.handle);
    });

    // Pods come before the Rangers in no pod.
    const pods: Map<number, {pod: ims.OnDutyPod, members: ims.OnDutyRanger[]}> = new Map();
    const podless: ims.OnDutyRanger[] = [];
    for (const ranger of onDuty) {
        if (ranger.pod == null) {
            podless.push(ranger);
            continue;
        }
        let group = pods.get(ranger.pod.id);
        if (group == null) {
            group = {pod: ranger.pod, members: []};
            pods.set(ranger.pod.id, group);
        }
        group.members.push(ranger);
    }

    // Shift pods go above the other types. The sort is stable, so each kind
    // keeps the order of its first members.
    const podGroups = [...pods.values()].sort((a, b): number =>
        Number(b.pod.type === "shift") - Number(a.pod.type === "shift"));

    clearOnDutyLists();
    const attached = attachedRangerRoles();
    for (const {pod, members} of podGroups) {
        el.onDutyList.append(onDutyGroupRow(podLabel(pod), pod));
        for (const ranger of members) {
            el.onDutyList.append(onDutyRow(ranger.handle, ranger.position, attached.has(ranger.handle), ranger.position, pod));
        }
    }
    if (pods.size > 0 && podless.length > 0) {
        el.onDutyList.append(onDutyGroupRow("Not in a pod", null));
    }
    for (const ranger of podless) {
        el.onDutyList.append(onDutyRow(ranger.handle, ranger.position, attached.has(ranger.handle), ranger.position, null));
    }
    const onDutyHandles = new Set(onDuty.map((r: ims.OnDutyRanger): string => r.handle));
    const others = [...attached.keys()]
        .filter((handle: string): boolean => !onDutyHandles.has(handle))
        .sort((a: string, b: string): number => a.localeCompare(b));
    for (const handle of others) {
        el.onDutyOtherList.append(onDutyRow(handle, attached.get(handle)!, true, null, null));
    }
    el.onDutyOtherHeading.classList.toggle("hidden", others.length === 0);
    setOnDutyMessage(onDuty.length === 0 ? "Nobody was on duty then." : null);
    filterOnDutyRangers();
    updatePodCheckboxes();
    updateOnDutySubmit();
}

function setOnDutyMessage(message: string|null): void {
    el.onDutyMessage.textContent = message??"";
    el.onDutyMessage.classList.toggle("hidden", message == null);
}

function onDutyRows(): HTMLLIElement[] {
    return Array.from(el.onDutyModal.querySelectorAll<HTMLLIElement>("li[data-handle]"));
}

function onDutyGroupHeaders(): HTMLLIElement[] {
    return Array.from(el.onDutyList.querySelectorAll<HTMLLIElement>("li[data-group-header]"));
}

// The rows under a group heading. The podless rows have no group.
function onDutyGroupMembers(header: HTMLLIElement): HTMLLIElement[] {
    const group = header.dataset["groupHeader"]!;
    return Array.from(el.onDutyList.querySelectorAll<HTMLLIElement>("li[data-handle]"))
        .filter((li: HTMLLIElement): boolean => (li.dataset["group"] ?? "") === group);
}

export function filterOnDutyRangers(): void {
    const filter = normalize(el.onDutyFilter.value);
    for (const li of onDutyRows()) {
        const text = normalize(`${li.dataset["handle"]} ${li.dataset["detail"]} ${li.dataset["groupLabel"] ?? ""}`);
        li.classList.toggle("hidden", !text.includes(filter));
    }
    for (const header of onDutyGroupHeaders()) {
        const anyShown = onDutyGroupMembers(header).some((li: HTMLLIElement): boolean => !li.classList.contains("hidden"));
        header.classList.toggle("hidden", !anyShown);
    }
}

// A pod's checkbox is checked when all its members are, and mixed when some are.
function updatePodCheckboxes(): void {
    for (const header of onDutyGroupHeaders()) {
        const podCheckbox = header.querySelector("input");
        if (podCheckbox == null) {
            continue;
        }
        const checked = onDutyGroupMembers(header).map((li: HTMLLIElement): boolean => li.querySelector("input")!.checked);
        podCheckbox.checked = checked.every((c: boolean): boolean => c);
        podCheckbox.indeterminate = !podCheckbox.checked && checked.some((c: boolean): boolean => c);
    }
}

function pickOnDutyRanger(e: Event): void {
    const checkbox = e.target;
    if (!(checkbox instanceof HTMLInputElement) || checkbox.type !== "checkbox") {
        return;
    }
    const li = checkbox.closest("li");
    if (li == null) {
        return;
    }
    if (li.dataset["groupHeader"] != null) {
        for (const member of onDutyGroupMembers(li)) {
            member.querySelector("input")!.checked = checkbox.checked;
            onDutyChoices.set(member.dataset["handle"]!, checkbox.checked);
        }
    } else if (li.dataset["handle"]) {
        onDutyChoices.set(li.dataset["handle"], checkbox.checked);
    }
    updatePodCheckboxes();
    updateOnDutySubmit();
}

interface OnDutyChanges {
    adds: ims.OnDutyRanger[];
    removes: string[];
}

function pendingOnDutyChanges(): OnDutyChanges {
    const changes: OnDutyChanges = {adds: [], removes: []};
    for (const li of onDutyRows()) {
        const checked = li.querySelector("input")!.checked;
        const attached = li.dataset["attached"] === "true";
        const handle = li.dataset["handle"]!;
        if (checked && !attached) {
            changes.adds.push({handle: handle, position: li.dataset["position"]!});
        } else if (!checked && attached) {
            changes.removes.push(handle);
        }
    }
    return changes;
}

function rangerCount(n: number): string {
    return `${n} Ranger${n === 1 ? "" : "s"}`;
}

function updateOnDutySubmit(): void {
    const {adds, removes} = pendingOnDutyChanges();
    let label = "No changes";
    if (adds.length > 0 && removes.length > 0) {
        label = `Add ${adds.length}, remove ${removes.length}`;
    } else if (adds.length > 0) {
        label = `Add ${rangerCount(adds.length)}`;
    } else if (removes.length > 0) {
        label = `Remove ${rangerCount(removes.length)}`;
    }
    el.onDutySubmit.textContent = label;
    el.onDutySubmit.disabled = adds.length === 0 && removes.length === 0;
}

// Each Ranger added gets their position as their role. The roles of those
// already on the Incident are left alone.
export async function applyOnDutyChanges(): Promise<void> {
    // Someone else may have changed the roster since the dialog was drawn.
    // Re-adding a Ranger would overwrite the role they were given, and removing
    // one who's already gone would just fail.
    const attached = attachedRangerRoles();
    const pending = pendingOnDutyChanges();
    const adds = pending.adds.filter((r: ims.OnDutyRanger): boolean => !attached.has(r.handle));
    const removes = pending.removes.filter((handle: string): boolean => attached.has(handle));
    onDutyModal.hide();
    if (adds.length === 0 && removes.length === 0) {
        return;
    }

    if (ims.pathIds.incidentNumber == null) {
        // Incident doesn't exist yet. Create it first.
        const {err} = await sendEdits({});
        if (err != null) {
            return;
        }
    }

    const rangerURL = (handle: string): string => (
        ims.urlReplace(url_incidentRanger)
            .replace("<incident_number>", ims.pathIds.incidentNumber!.toString())
            .replace("<ranger_name>", encodeURIComponent(handle))
    );
    const [addErrs, removeErrs] = await Promise.all([
        Promise.all(adds.map((ranger: ims.OnDutyRanger): Promise<string|null> =>
            chainMutation(async (): Promise<string|null> => {
                const {err} = await ims.fetchNoThrow(rangerURL(ranger.handle), {
                    body: JSON.stringify({handle: ranger.handle, role: ranger.position}),
                });
                return err === null ? null : `${ranger.handle} (${err})`;
            }),
        )),
        Promise.all(removes.map((handle: string): Promise<string|null> =>
            chainMutation(async (): Promise<string|null> => {
                const {err} = await ims.fetchNoThrow(rangerURL(handle), {method: "DELETE"});
                return err === null ? null : `${handle} (${err})`;
            }),
        )),
    ]);
    const failures: string[] = [];
    const failedAdds = addErrs.filter((err: string|null): boolean => err !== null);
    if (failedAdds.length > 0) {
        failures.push(`Failed to add Rangers: ${failedAdds.join(", ")}`);
    }
    const failedRemoves = removeErrs.filter((err: string|null): boolean => err !== null);
    if (failedRemoves.length > 0) {
        failures.push(`Failed to remove Rangers: ${failedRemoves.join(", ")}`);
    }
    if (failures.length > 0) {
        ims.setErrorMessage(failures.join(". "));
    }
}

export async function addIncidentType(): Promise<void> {
    let typeInput = el.incidentTypeAdd.value;

    const currentIncidentTypes = incident!.incident_type_ids??[];

    // fuzzy-match on incidentType, to allow case insensitivity and
    // leading/trailing whitespace.
    const normalizedTypeInput = normalize(typeInput);
    // let validTypeInput: string = "";
    let validTypeInputId: number|null = null;
    for (const validType of allIncidentTypes) {
        if (!validType.hidden && validType.name && normalizedTypeInput === normalize(validType.name)) {
            validTypeInputId = validType.id??null;
            break;
        }
    }
    if (validTypeInputId == null) {
        // Not a valid incident type
        el.incidentTypeAdd.value = "";
        return;
    }

    if (currentIncidentTypes.includes(validTypeInputId)) {
        // Already in the list, so... move along.
        el.incidentTypeAdd.value = "";
        return;
    }

    el.incidentTypeAdd.disabled = true;

    if (ims.pathIds.incidentNumber == null) {
        // Incident doesn't exist yet. Create it first, since the type is
        // attached through a sub-resource of the Incident.
        const {err} = await sendEdits({});
        if (err != null) {
            ims.controlHasError(el.incidentTypeAdd);
            el.incidentTypeAdd.value = "";
            el.incidentTypeAdd.disabled = false;
            return;
        }
    }

    const err = await chainMutation((): Promise<string|null> => attachIncidentType(validTypeInputId));
    if (err != null) {
        ims.controlHasError(el.incidentTypeAdd);
        el.incidentTypeAdd.value = "";
        el.incidentTypeAdd.disabled = false;
        return;
    }
    el.incidentTypeAdd.value = "";
    el.incidentTypeAdd.disabled = false;
    ims.controlHasSuccess(el.incidentTypeAdd);
    el.incidentTypeAdd.focus();
}


export async function detachFieldReport(sender: HTMLElement): Promise<void> {
    const parent: HTMLElement = sender.parentElement!;
    const frNumber = parent.dataset["frNumber"]||null;
    const visitNumber = parent.dataset["visitNumber"]||null;

    let err: string|null = null;
    if (frNumber) {
        const url = (
            `${ims.urlReplace(url_fieldReports)}/${frNumber}` +
            `?action=detach&incident=${ims.pathIds.incidentNumber}`
        );
        ({err} = await ims.fetchNoThrow(url, {
            body: JSON.stringify({}),
        }));
    } else if (visitNumber) {
        const url = `${ims.urlReplace(url_visits)}/${visitNumber}`;
        const visit: ims.Visit = {
            event: ims.pathIds.eventName,
            number: ims.parseInt10(visitNumber),
            incident: 0,
        };
        ({err} = await ims.fetchNoThrow(url, {
            body: JSON.stringify(visit),
        }));
    }
    if (err != null) {
        const message = `Failed to detach field report ${err}`;
        console.log(message);
        await loadAllVisits();
        await loadAllFieldReports();
        await renderFieldReportData();
        ims.setErrorMessage(message);
        return;
    }
    await loadIncident();
    await loadAllVisits();
    await loadAllFieldReports();
    await renderFieldReportData();
}


export async function attachFieldReport(): Promise<void> {
    if (ims.pathIds.incidentNumber == null) {
        // Incident doesn't exist yet. Create it first.
        const {err} = await sendEdits({});
        if (err != null) {
            return;
        }
    }

    let err: string | null = null;
    if (el.attachedFieldReportAdd.value.startsWith("FR#")) {
        const fieldReportNumber = el.attachedFieldReportAdd.value.substring("FR#".length);
        const url = (
            `${ims.urlReplace(url_fieldReports)}/${fieldReportNumber}` +
            `?action=attach&incident=${ims.pathIds.incidentNumber}`
        );
        ({err} = await ims.fetchNoThrow(url, {
            body: JSON.stringify({}),
        }));
    } else if (el.attachedFieldReportAdd.value.startsWith("VS#")) {
        const visitNumber = el.attachedFieldReportAdd.value.substring("VS#".length);
        const url = `${ims.urlReplace(url_visits)}/${visitNumber}`;
        const visit: ims.Visit = {
            event: ims.pathIds.eventName,
            number: ims.parseInt10(visitNumber),
            incident: ims.pathIds.incidentNumber,
        };
        ({err} = await ims.fetchNoThrow(url, {
            body: JSON.stringify(visit),
        }));
    }
    if (err != null) {
        const message = `Failed to attach: ${err}`;
        console.log(message);
        await loadAllVisits();
        await loadAllFieldReports();
        await renderFieldReportData();
        ims.setErrorMessage(message);
        ims.controlHasError(el.attachedFieldReportAdd);
        return;
    }
    await loadIncident();
    await loadAllVisits();
    await loadAllFieldReports();
    await renderFieldReportData();
    ims.controlHasSuccess(el.attachedFieldReportAdd);
}

// Like removeIncidentType, this says "unlink this one Incident" rather than
// replacing the whole list, so two rapid X clicks can't undo each other.
export async function unlinkIncident(sender: HTMLElement): Promise<void> {
    const parent = sender.parentElement as HTMLElement;
    const linkedEventName = parent.dataset["eventName"];
    const linkedIncidentNumber = ims.parseInt10(parent.dataset["incidentNumber"]);
    if (!linkedEventName || linkedIncidentNumber == null) {
        return;
    }
    const button = sender as HTMLButtonElement;
    button.disabled = true;
    try {
        await chainMutation((): Promise<string|null> => setIncidentLink(
            "DELETE", linkedEventName, linkedIncidentNumber));
    } finally {
        // On success the list has been redrawn and this button is gone, so this
        // only matters for the error case.
        button.disabled = false;
    }
}

// setIncidentLink links (POST) or unlinks (DELETE) one other Incident.
async function setIncidentLink(
    method: "POST"|"DELETE", linkedEventName: string, linkedIncidentNumber: number,
): Promise<string|null> {
    const url = (
        ims.urlReplace(url_incidentLinkedIncident)
            .replace("<incident_number>", ims.pathIds.incidentNumber!.toString())
            .replace("<linked_event_name>", encodeURIComponent(linkedEventName))
            .replace("<linked_incident_number>", linkedIncidentNumber.toString())
    );
    const {err} = await ims.fetchNoThrow(url, method === "DELETE"
        ? {method: "DELETE"}
        : {body: JSON.stringify({})},
    );
    if (err != null) {
        const verb = method === "DELETE" ? "unlink" : "link";
        const message = `Failed to ${verb} incident: ${err}`;
        await loadAndDisplayIncident();
        ims.setErrorMessage(message);
        return message;
    }
    await loadAndDisplayIncident();
    return null;
}

export async function linkIncident(input: HTMLInputElement): Promise<void> {
    // Blurring the field after clearing it fires this handler with nothing to
    // do. Bail before the create below, so that doesn't conjure an Incident.
    if (!input.value.trim()) {
        return;
    }

    if (ims.pathIds.incidentNumber == null) {
        // Incident doesn't exist yet. Create it first.
        const {err} = await sendEdits({});
        if (err != null) {
            return;
        }
    }

    const currentEventName: string = ims.pathIds.eventName!;
    const currentEventId = (allEvents??[]).find(value => value.name === currentEventName)!.id;
    // One entry per Incident the user asked to link, each sent as its own
    // request below.
    const toLink: {eventName: string, number: number}[] = [];

    for (let eventAndIncident of input.value.trim().split(",")) {
        // Assume the current event unless another is specified
        let eventName: string = currentEventName;
        let eventID: number|null = currentEventId;
        let incidentNumber: number|null = null;

        eventAndIncident = eventAndIncident.trim();
        // Remove any "#" prefix, since "#123" means the same as "123" (current event, IMS #123).
        if (eventAndIncident.startsWith("#")) {
            eventAndIncident = eventAndIncident.substring(1);
        }

        if (!eventAndIncident.includes("#")) {
            incidentNumber = ims.parseInt10(eventAndIncident.trim());
        }
        if (eventAndIncident.indexOf("#") > 0) {
            let eventAndIncidentPair: string[] = eventAndIncident.split("#", 2);
            eventName = (eventAndIncidentPair[0]??"").trim();
            if (!eventName) {
                ims.controlHasError(input);
                ims.setErrorMessage(`Invalid format for linked incident. Got '${eventAndIncident}'`);
                input.value = "";
                input.disabled = false;
                return;
            }
            eventID = (allEvents??[]).find(value => value.name === eventName)?.id||null;
            if (!eventID) {
                ims.controlHasError(input);
                ims.setErrorMessage(`There is no Event for name '${eventName}' or you're not may not be authorized to access it`);
                input.value = "";
                input.disabled = false;
                return;
            }
            incidentNumber = ims.parseInt10((eventAndIncidentPair[1]??"").trim());
        }
        if (incidentNumber == null) {
            ims.controlHasError(input);
            ims.setErrorMessage(`Invalid Incident number for linked incident. Got '${eventAndIncident}'`);
            input.value = "";
            input.disabled = false;
            return;
        }
        const selfLink: boolean = eventID === currentEventId && incidentNumber === incident?.number;
        if (!selfLink) {
            toLink.push({eventName: eventName, number: incidentNumber});
        }
    }

    if (toLink.length === 0) {
        ims.controlHasError(input);
        ims.setErrorMessage("No valid other incidents were provided for linking");
        input.value = "";
        input.disabled = false;
        return;
    }

    input.disabled = true;
    // One request per Incident, in the order given. A failure stops the rest;
    // the links already made stay made, since each is independent of the others.
    for (const link of toLink) {
        const err = await chainMutation((): Promise<string|null> => setIncidentLink(
            "POST", link.eventName, link.number));
        if (err != null) {
            ims.controlHasError(input);
            input.value = "";
            input.disabled = false;
            return;
        }
    }
    input.value = "";
    input.disabled = false;
    ims.controlHasSuccess(input);
    input.focus();
}


// The success callback for a report entry strike call.
async function onStrikeSuccess(): Promise<void> {
    // The stricken entry may belong to an attached Field Report or Visit.
    attachedFieldReportDetails.clear();
    attachedVisitDetails.clear();
    await loadAndDisplayIncident();
    await loadAllVisits();
    await loadAllFieldReports();
    await renderFieldReportData();
    ims.clearErrorMessage();
}
ims.setOnStrikeSuccess(onStrikeSuccess);

// Handle for the pending "Uploaded ✓" revert, so a fresh upload can cancel a
// stale revert from a previous one.
let attachFileRevertTimeout: number|null = null;

export async function attachFile(): Promise<void> {
    if (attachFileRevertTimeout != null) {
        window.clearTimeout(attachFileRevertTimeout);
        attachFileRevertTimeout = null;
    }
    if (ims.pathIds.incidentNumber == null) {
        // Incident doesn't exist yet.  Create it first.
        const {err} = await sendEdits({});
        if (err != null) {
            return;
        }
    }
    const formData = new FormData();

    for (const f of el.attachFileInput.files??[]) {
        // this must match the key sought by the server
        formData.append("imsAttachment", f);
    }

    const attachURL = ims.urlReplace(url_incidentAttachments)
        .replace("<incident_number>", (ims.pathIds.incidentNumber??"").toString());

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
        await loadAndDisplayIncident();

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
