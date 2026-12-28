"""End-to-end through the FastAPI app with the template's sample data, 'today' = 21-Dec-2026."""
import re


async def test_banner_matches_template(client):
    r = (await client.get("/api/summary")).json()
    assert r["bayan_overdue"] == 3          # EXMP0000003 + SMPL0000004 (sea) + 157-12345675 (air)
    assert r["sea"]["bayan_overdue"] == 2   # the Sea Tracker banner in the template says "2 Bayan overdue"
    assert r["demurrage_risk"] == 1         # SMPL0000001
    assert r["not_ready"] == 0 and r["empty_return"] == 0


async def test_sea_list_statuses_and_alerts(client):
    rows = {r["bl_no"]: r for r in (await client.get("/api/sea")).json()}
    assert set(rows) == {"SMPL0000001", "DEMO0000002", "EXMP0000003", "SMPL0000004"}      # archived row hidden
    assert rows["SMPL0000001"]["status"] == "Partially Pulled Out"
    assert rows["SMPL0000001"]["first_container_label"] == "MSCU1234565 (+1)"
    assert rows["SMPL0000001"]["row_severity"] == "red"
    assert rows["DEMO0000002"]["status"] == "In Transit" and rows["DEMO0000002"]["alerts"] == []
    assert rows["EXMP0000003"]["imp_no"] == "1000003" and rows["EXMP0000003"]["row_severity"] == "amber"
    assert rows["SMPL0000004"]["fasah_status_display"] == "D/O Not Linked"                 # D/O date empty


async def test_action_board_matches_template(client):
    ab = (await client.get("/api/action-board")).json()
    top = [(r["identifier"], r["issue"], r["more"]) for r in ab["actions"]]
    assert ("SMPL0000001", "Demurrage risk - day 6 since ETA, not pulled out", 0) in top
    assert ("EXMP0000003", "Manifested - ready for Bayan", 2) in top
    assert ("SMPL0000004", "ETA within 2 days - not manifested yet", 2) in top
    assert ab["actions"][0]["severity"] == "red"                                            # red first
    assert [s["count"] for s in ab["stages"]] == [0, 0, 0, 1, 0]                            # SMPL0000001 is "4 · Ready for Pullout"
    assert ab["stage_items"][0]["pending"] == "Pull out balance containers" and ab["stage_items"][0]["days"] == 6
    pre = {p["status"]: p for p in ab["prealert"]}
    assert pre["Pre-alert Email Sent"]["sea"] == 2 and pre["Pre-alert Email Sent"]["air"] == 2     # both AWBs still open (A02 collected, not delivered)
    assert [d["identifier"] for d in ab["docs_pending"]][:2] == ["EXMP0000003", "157-12345675"]   # nearest/overdue ETA first
    assert ab["health"]["ok"]


async def test_dashboard_sales_matches_template(client):
    d = (await client.get("/api/dashboard")).json()
    sp = {r["sales_person"]: r for r in d["sales"]}
    assert (sp["Sales Person 1"]["total"], sp["Sales Person 1"]["sea"], sp["Sales Person 1"]["air"]) == (4, 3, 1)
    assert (sp["Sales Person 2"]["total"], sp["Sales Person 2"]["completed"]) == (3, 1)
    assert round(sp["Sales Person 2"]["pct_completed"], 2) == 0.33
    assert d["sea"]["total_bls"] == 5 and d["sea"]["active_bls"] == 4 and d["sea"]["total_containers"] == 5   # LCL not counted
    assert d["air"]["total_open"] == 2


async def test_duplicate_bl_and_awb_return_409_with_existing_id(client):
    sea = {r["bl_no"]: r for r in (await client.get("/api/sea")).json()}
    r = await client.post("/api/sea", json={"bl_no": "smpl0000001", "container_no": "ABCD1234567"})
    assert r.status_code == 409
    d = r.json()["detail"]
    assert d["existing_id"] == sea["SMPL0000001"]["id"] and d["kind"] == "sea"
    # renaming another BL onto an existing one is blocked too
    r = await client.patch(f"/api/sea/{sea['DEMO0000002']['id']}", json={"bl_no": "EXMP0000003"})
    assert r.status_code == 409
    r = await client.post("/api/air", json={"mawb_hawb_no": "157-12345675"})
    assert r.status_code == 409 and r.json()["detail"]["kind"] == "air"
    assert (await client.post("/api/air", json={"mawb_hawb_no": "157-1234"})).status_code == 422


async def test_bayan_entry_autofills_issue_date_and_is_editable(client):
    sid = {r["bl_no"]: r["id"] for r in (await client.get("/api/sea")).json()}["SMPL0000004"]
    s = (await client.patch(f"/api/sea/{sid}", json={"bayan_no": "555"})).json()["shipment"]
    assert s["bayan_issued_date"] == "2026-12-21" and s["status"] == "Bayan Submitted"
    s = (await client.patch(f"/api/sea/{sid}", json={"bayan_issued_date": "2026-12-18"})).json()["shipment"]
    assert s["bayan_issued_date"] == "2026-12-18"


async def test_consignee_autofills_imp_no(client):
    cons = {c["name_en"]: c for c in (await client.get("/api/lookups")).json()["consignees"]}
    sid = {r["bl_no"]: r["id"] for r in (await client.get("/api/sea")).json()}["DEMO0000002"]
    s = (await client.patch(f"/api/sea/{sid}", json={"consignee_id": cons["Example Foods Est."]["id"]})).json()["shipment"]
    assert s["imp_no"] == "1000003"


async def test_new_shipments_get_separate_auto_jops(client):
    assert (await client.get("/api/sea/next-jop")).json()["jop"] == "JOP-005"
    sea = (await client.post("/api/sea", json={"bl_no": "AUTOSEA1", "container_no": "TBA", "jop": "JOP-999"})).json()
    assert sea["jop"] == "JOP-005"

    assert (await client.get("/api/air/next-jop")).json()["jop"] == "JOP-A03"
    air = (await client.post("/api/air", json={"mawb_hawb_no": "999-00000001", "jop": "JOP-A99"})).json()
    assert air["jop"] == "JOP-A03"


async def test_pullout_generates_pod_pdf(client):
    sea = {r["bl_no"]: r for r in (await client.get("/api/sea")).json()}["SMPL0000004"]
    cid = sea["containers"][0]["id"]
    r = (await client.patch(f"/api/sea/containers/{cid}", json={"pullout_from_port_date": "2026-12-21"})).json()
    assert r["pod_generated"] and r["pod_url"].startswith("/api/pods/POD_SMPL0000004")
    pdf = await client.get(r["pod_url"])
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    assert r["shipment"]["status"] == "Pulled Out"


async def test_add_containers_fills_tba_then_appends_and_validates(client):
    created = (await client.post("/api/sea", json={"bl_no": "NEWBL1", "container_no": "TBA", "eta": "2026-12-30"})).json()
    r = await client.post(f"/api/sea/{created['id']}/containers/bulk",
                          json={"text": "MSCU1111111, MSCU2222222\nbad-no\nMSCU1111111\nMSKU9876543"})
    body = r.json()
    assert body["filled_tba"] == ["MSCU1111111"] and body["added"] == ["MSCU2222222"]
    reasons = {x["value"]: x["reason"] for x in body["rejected"]}
    assert "wrong format" in reasons["bad-no"] and "duplicate" in reasons["MSCU1111111"] and "already in the tracker" in reasons["MSKU9876543"]
    assert body["shipment"]["first_container_label"] == "MSCU1111111 (+1)"


async def test_hide_closed_arrange_and_fasah_check(client):
    # close JOP-002 -> hidden by default, shown with include_closed
    sea = {r["bl_no"]: r for r in (await client.get("/api/sea")).json()}
    cid = sea["DEMO0000002"]["containers"][0]["id"]
    await client.patch(f"/api/sea/containers/{cid}", json={"empty_cntr_status": "Returned"})
    assert "DEMO0000002" not in {r["bl_no"] for r in (await client.get("/api/sea")).json()}
    assert "DEMO0000002" in {r["bl_no"] for r in (await client.get("/api/sea", params={"include_closed": True})).json()}
    # arrange: open by ETA asc, closed last
    await client.post("/api/sea/arrange")
    order = [r["bl_no"] for r in (await client.get("/api/sea", params={"include_closed": True})).json()]
    assert order == ["EXMP0000003", "SMPL0000001", "SMPL0000004", "DEMO0000002"]
    # FASAH mock: SMPL0000004 (ETA today, not manifested) becomes Manifested
    res = (await client.post("/api/sea/check-manifests")).json()
    assert "SMPL0000004" in res["updated"]
    row = {r["bl_no"]: r for r in (await client.get("/api/sea")).json()}["SMPL0000004"]
    assert row["manifested"] == "Manifested" and row["manifest_date"] == "2026-12-21"


async def test_archive_and_bayan_notifications(client):
    from app.database import SessionLocal
    from app.services import notifier, shipments
    async with SessionLocal() as s:
        msgs = await notifier.bayan_overdue_messages(s)
    subjects = [m[0] for m in msgs]
    assert "EXMP0000003 // 10-Dec-2026 // Example Foods Est. – NO BAYAN" in subjects
    assert "157-12345675 // 20-Dec-2026 // Demo Industries Ltd – NO BAYAN" in subjects
    # air AWB delivered 8 days ago is archived by the daily job
    aid = {r["mawb_hawb_no"]: r["id"] for r in (await client.get("/api/air")).json()}["065-11111111"]
    await client.patch(f"/api/air/{aid}", json={"delivered_to_client_date": "2026-12-12"})
    async with SessionLocal() as s:
        assert (await shipments.archive_closed(s))["air"] == 1
    assert [r["mawb_hawb_no"] for r in (await client.get("/api/air", params={"archived": True})).json()] == ["065-11111111"]


async def test_lists_and_awb_prefix_management(client):
    assert (await client.post("/api/lists/delivery_location", json={"value": "Tabuk"})).status_code == 201
    assert (await client.post("/api/lists/delivery_location", json={"value": "Tabuk"})).status_code == 409
    assert (await client.put("/api/lists/delivery_location/Jeddah", json={"value": "Jeddah Port"})).status_code == 200
    assert (await client.delete("/api/lists/delivery_location/Riyadh")).status_code == 204
    assert (await client.delete("/api/lists/shipping_line_status/D%2FO%20Linked")).status_code == 204     # value containing "/"
    lk = (await client.get("/api/lookups")).json()
    assert "Tabuk" in lk["lists"]["delivery_location"] and "Jeddah Port" in lk["lists"]["delivery_location"]
    assert "Riyadh" not in lk["lists"]["delivery_location"] and "D/O Linked" not in lk["lists"]["shipping_line_status"]
    assert (await client.post("/api/awb-prefixes", json={"prefix": "999", "airline": "Test Air", "gha": "SATS"})).status_code == 201
    awb = (await client.post("/api/air", json={"mawb_hawb_no": "999-00000001"})).json()
    assert awb["gha"] == "SATS"
    assert (await client.delete("/api/awb-prefixes/999")).status_code == 204
    cons = lk["consignees"][0]
    assert (await client.delete(f"/api/consignees/{cons['id']}")).status_code == 204
    assert (await client.put("/api/alert-settings/demurrage_risk_days", json={"value": 5})).json()["value"] == 5
