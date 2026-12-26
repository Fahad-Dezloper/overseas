"""Writes the teleprompter and the readable transcript from script.json."""
import json,pathlib
here=pathlib.Path(__file__).parent;out=here.parent;d=json.loads((here/"script.json").read_text())
(out/"teleprompter.html").write_text((here/"teleprompter.html").read_text().replace("/*SCRIPT*/",json.dumps(d,ensure_ascii=False)))
f=lambda t:f"{int(t//60)}:{int(t%60):02d}";S=d["scenes"];n=sum(len(l[1].split()) for s in S for l in s["say"])
m=[f"# Overseas pitch transcript\n\n{f(d["length"])} minutes, {n} words. Speak calmly, about 150 words a minute, with a short breath between lines. The lines are timed to `Overseas-pitch.mp4`.\n"]
for i,s in enumerate(S):
    e=S[i+1]["at"] if i+1<len(S) else d["length"]
    m.append(f"## {i+1}. {s['name']} ({f(s['at'])} to {f(e)})\n\n"+" ".join(l[1] for l in s["say"])+"\n")
(out/"TRANSCRIPT.md").write_text("\n".join(m))
