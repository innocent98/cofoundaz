"""FAKED, exactly as the API's own e2e does (the stub model can't grade `clear`): write five areas with
`clear` grades straight into the scratch DB, riskiest graded clear with no text, so the founder's next
real PATCH of the riskiest assumption (done in the UI) is the write that clears the brief.
Run from the API worktree with the walk env:  python grade.py <workspace_id>"""
import sys, uuid
from app.db.models.idea_brief import IdeaBrief
from app.db.session import SessionLocal
TEXT = {
    "problem": "Placeholder: market traders lose a day each week restocking because suppliers never confirm stock before the trip",
    "customer": "Placeholder: fabric traders in one city market with two to ten stalls who restock weekly and pay in cash",
    "solution": "Placeholder: a WhatsApp stock line that confirms supplier stock and price before the trader leaves the stall",
    "alternatives": "Placeholder: traders phone suppliers one by one today, or travel and hope the stock is there",
    "why_now": "Placeholder: almost every supplier in the market now answers business chat messages on their phone",
}
db = SessionLocal()
b = db.query(IdeaBrief).filter_by(startup_id=uuid.UUID(sys.argv[1])).one()
areas = {k: dict(v) for k, v in b.areas.items()}
for k, t in TEXT.items():
    areas[k].update(text=t, assessed_level="clear", source="coach", checked_at="2999-01-01T00:00Z")
areas["riskiest_assumption"].update(assessed_level="clear")
b.areas = areas; db.commit(); db.close(); print("graded", sys.argv[1])
