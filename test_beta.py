from fastapi.testclient import TestClient
from tempfile import TemporaryDirectory
import os
import main


def run():
    with TestClient(main.app, headers={"X-Portal": "beta"}) as w, TestClient(
        main.app, headers={"X-Portal": "beta"}
    ) as s:

        def post(c, p, **data):
            a = c.post("/api/" + p, json=data)
            assert a.status_code == 200, a.text
            return a.json()

        post(w, "login", id="admin", password="admin123")
        post(s, "login", id="CS101", password="test123")
        i = post(w, "issue", label="Daily test", type="Auto")
        assert s.post("/api/qr", json={"id": i}).status_code == 403
        token = post(w, "qr", id=i)
        saved = post(s, "scan", token=token, request="once")
        assert (
            saved["direction"] == "IN"
            and post(s, "scan", token=token, request="once") == saved
        )
        assert (
            s.post("/api/scan", json={"token": token, "request": "twice"}).status_code
            == 403
        )
        with main.connect() as db:
            db.execute("update scan_logs set ts=ts-61")
        assert post(s, "scan", token=token, request="back")["direction"] == "OUT"
        assert len(post(w, "gate")["logs"]) == 2
        post(w, "close", id=i)
        assert (
            s.post("/api/scan", json={"token": token, "request": "third"}).status_code
            == 403
        )
        post(
            s,
            "change",
            table="applications",
            value={"type": "Home leave", "status": "Pending"},
        )
        row = post(w, "state")["db"]["applications"][0]
        post(
            w,
            "change",
            table="applications",
            id=row["id"],
            value={"status": "Approved"},
        )
        assert post(s, "state")["db"]["applications"][0]["status"] == "Approved"
        assert len(post(s, "state")["db"]["students"]) == 1
        print("PASS gate, roles, duplicate, IN/OUT, shared approvals")


if __name__ == "__main__":
    with TemporaryDirectory() as d:
        main.DB = os.path.join(d, "test.sqlite")
        main.initialize()
        run()
