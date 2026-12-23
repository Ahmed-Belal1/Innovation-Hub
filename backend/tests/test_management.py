from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import json

from backend.app.config import STAGES
from backend.app.db import connect
from backend.tests.test_contributions import APITestCase, draft

QUEUE = "/management/ideas"
REPORT = "/management/analytics"
CARD = dict(impact=4, feasibility=4, alignment=5, ease=3, priority="High", rationale="Private scoring rationale")
PILOT = dict(pilot_owner_id=1, pilot_test="Run a private reprint test", review_on="2030-01-20")


class ManagementTests(APITestCase):
    def read(self, key):
        return self.call(f"{QUEUE}/{key}", "manager")

    def submit(self, role="employee"):
        return self.call("/ideas", role, "POST", draft(), 201)["id"]

    def move(self, key, target, version, expected=200, **fields):
        return self.call(f"{QUEUE}/{key}/transitions", "manager", "POST",
                         dict(target=target, expected_version=version, **fields), expected)

    def score(self, key, version, expected=200, **changes):
        return self.call(f"{QUEUE}/{key}/evaluation", "manager", "PUT",
                         dict(CARD, expected_version=version, **changes), expected)

    def totals(self, total, stages, evaluated):
        data = self.call(REPORT, "manager")
        self.assertEqual((data["total"],data["contributors"],data["evaluated"]), (total,12,evaluated))
        self.assertEqual(data["stages"], dict(zip(STAGES, stages)))
        for name in ("categories","departments"):
            self.assertEqual(sum(row["count"] for row in data[name]),total)
        self.assertEqual(data["categories"][-1],{"id":8,"name":"Other","count":0})
        self.assertEqual(len(data["activity"]),8)
        return data

    def test_interview_restart_and_public_privacy(self):
        self.totals(24,(6,6,4,3,3,2),12)
        key = self.submit()
        self.totals(25,(7,6,4,3,3,2),12)
        self.move(key,"Under Review",1)
        self.totals(25,(6,7,4,3,3,2),12)
        scored = self.score(key,2)
        self.assertEqual(scored["evaluation"]["total"],16)
        self.assertEqual(scored["evaluation"]["reviewer"],"Omar Nabil")
        self.assertEqual(scored["idea"]["status"],"Under Review")
        self.totals(25,(6,7,4,3,3,2),13)
        self.move(key,"Shortlisted",3,reason="Confidential shortlist decision")
        self.running.__exit__(None,None,None)
        self.start()
        report = self.totals(25,(6,6,5,3,3,2),13)
        self.assertEqual(report["activity"][0]["event"],"Shortlisted")
        self.assertNotIn("Confidential",json.dumps(report))
        review = self.read(key)
        self.assertEqual(review["version"],4)
        self.assertEqual(review["evaluation"],scored["evaluation"])
        ranked = self.call(QUEUE+"?sort=priority","manager")
        self.assertEqual(sum(bool(row["evaluation"]) for row in ranked),13)
        coordinates = [row["id"] for row in ranked if row["evaluation"] and
                       (row["evaluation"]["impact"],row["evaluation"]["feasibility"]) == (4,4)]
        self.assertEqual(len(coordinates),5)
        self.assertIn(key,coordinates)
        self.assertEqual(review["decisions"][0]["private_note"],"Confidential shortlist decision")
        self.assertEqual(self.call("/preview")["recent"][0]["status"],"Shortlisted")
        self.assertEqual(self.call("/challenges/1")["submissions"],4)
        for role in ("employee","manager"):
            record = self.call(f"/ideas/{key}",role)
            self.assertEqual([e["status"] for e in record["history"]],list(STAGES[:3]))
            for path in ("/ideas?limit=50",f"/ideas/{key}","/preview","/bootstrap","/challenges/1"):
                body=json.dumps(self.call(path,role))
                for private in ("priority","evaluation","rationale","private_note","reviewer","expected_version",
                                "Confidential shortlist","Private scoring","pilot_test","decisions","alignment"):
                    self.assertNotIn(private,body)

    def test_manager_gate_and_ownership(self):
        for role in (None,"employee","invalid"):
            for url, op, body in [(QUEUE,"GET",None),(REPORT,"GET",None),("/management/preview","GET",None),
                                  (QUEUE+"/1","GET",None),(QUEUE+"/1/evaluation","PUT",{}),
                                  (QUEUE+"/1/transitions","POST",{})]:
                self.call(url,role,op,body,403)
        key = self.submit("manager")
        self.assertTrue(self.read(key)["idea"]["is_author"])
        self.assertEqual(self.read(key)["next_stages"],[])
        self.score(key,1,403)
        for stage in STAGES[1:]:
            self.move(key,stage,1,403)
        self.assertEqual(self.read(key)["version"],1)

    def test_invalid_changes_and_revision(self):
        key = self.submit()
        self.score(key,1,409)
        for target in ("Pilot","Implemented","Shortlisted"):
            self.move(key,target,1,409)
        self.move(key,"Under Review",1)
        self.move(key,"Shortlisted",2,409,reason="No score")
        for field,value in (("impact",0),("impact",6),("feasibility",True),("alignment",1.5),
                            ("ease",None),("priority","Urgent"),("rationale"," "),("reviewer_id",1)):
            self.score(key,2,422,**{field:value})
        self.call(f"{QUEUE}/{key}/evaluation","manager","PUT",{"expected_version":2,"impact":5},422)
        self.assertEqual(self.read(key)["version"],2)
        self.score(key,2)
        self.score(key,2,409)
        self.move(key,"Shortlisted",2,409,reason="Stale")
        updated = self.score(key,3,impact=2,feasibility=1,priority="Low")
        self.assertEqual(updated["evaluation"]["total"],11)
        point = next(r["evaluation"] for r in self.call(QUEUE+"?sort=priority","manager") if r["id"]==key)
        self.assertEqual((point["impact"],point["feasibility"]),(2,1))
        self.move(key,"Shortlisted",4,422)
        self.move(key,"Shortlisted",4,422,reason="   ")
        self.move(key,"Shortlisted",4,reason="Ready")
        self.score(key,5,409)
        self.assertEqual(self.read(key)["evaluation"]["impact"],2)

    def test_pilot_implementation_and_archiving(self):
        key = self.submit()
        self.move(key,"Under Review",1)
        self.score(key,2)
        self.move(key,"Shortlisted",3,reason="Begin verification")
        for field in PILOT:
            self.move(key,"Pilot",4,422,**{k:v for k,v in PILOT.items() if k!=field})
        for data in (dict(PILOT,review_on="2030-02-30"),dict(PILOT,pilot_owner_id=999)):
            self.move(key,"Pilot",4,422,**data)
        pilot=self.move(key,"Pilot",4,**PILOT)
        self.assertEqual(pilot["pilot_owner"],"Salma Hassan")
        self.move(key,"Implemented",5,422)
        self.move(key,"Implemented",5,422,outcome=" ")
        result=self.move(key,"Implemented",5,outcome="Private completion record")
        self.assertEqual(result["next_stages"],[])
        self.assertEqual(result["pilot_test"],PILOT["pilot_test"])
        self.move(key,"Archived",6,409,reason="Too late")
        self.assertNotIn("Private completion",json.dumps(self.call(f"/ideas/{key}")))
        for stage in STAGES[:4]:
            first=self.call(QUEUE+"?status="+stage.replace(" ","%20"),"manager")[0]
            n=first["id"]
            v=self.read(n)["version"]
            self.move(n,"Archived",v,422)
            closed=self.move(n,"Archived",v,reason="Stop here")
            self.assertEqual(closed["decisions"][0]["private_note"],"Stop here")
            self.assertTrue(self.call(f"/ideas/{n}")["read_only"])
            self.move(n,"Under Review",v+1,409)
        self.running.__exit__(None,None,None)
        self.start()
        self.assertEqual(self.read(key)["outcome"],"Private completion record")
        self.assertEqual(self.read(n)["idea"]["status"],"Archived")

    def test_queue_filters_order_and_scores(self):
        rows=self.call(QUEUE,"manager")
        self.assertEqual(len(rows),24)
        self.assertTrue(all(r["status"]=="Submitted" for r in rows[:6]))
        self.assertEqual(rows[:6],sorted(rows[:6],key=lambda r:r["created_at"]))
        query="?q=cartons&status=Pilot&category_id=3&department_id=2&priority=High"
        self.assertEqual([r["id"] for r in self.call(QUEUE+query,"manager")],[9])
        self.assertEqual(len(self.call(QUEUE+"?priority=unscored","manager")),12)
        ranking=self.call(QUEUE+"?sort=priority","manager")
        self.assertEqual(ranking[0]["evaluation"]["total"],18)
        self.assertIsNone(ranking[-1]["evaluation"])
        group=[r for r in ranking if r["evaluation"] and (r["evaluation"]["impact"],r["evaluation"]["feasibility"])==(4,4)]
        self.assertGreater(len(group),1)
        original=self.read(9)["evaluation"]
        self.call("/ideas/9/vote","employee","DELETE")
        self.assertEqual(self.read(9)["evaluation"],original)
        self.call(QUEUE+"?sort=invalid","manager",expected=422)
        self.call(QUEUE+"/999","manager",expected=404)

    def test_racing_writes_and_transaction_rollback(self):
        key=self.submit()
        def save(_):
            result = self.move(key,"Under Review",1,(200,409))
            return result.get("code", "saved")
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(save,range(2))),["conflict","saved"])
        self.assertEqual(len(self.read(key)["decisions"]),2)
        with closing(connect(self.path)) as db, db:
            db.execute("""CREATE TRIGGER reject_event BEFORE INSERT ON status_history
                         BEGIN SELECT RAISE(ABORT,'Simulated fault'); END""")
        self.move(key,"Archived",2,503,reason="Rollback")
        result=self.read(key)
        self.assertEqual((result["version"],result["idea"]["status"],len(result["decisions"])),(2,"Under Review",2))
