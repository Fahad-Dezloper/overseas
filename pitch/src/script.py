"""The words of the pitch. Works out when each line is said and writes script.json."""
import json,pathlib
S=[("title","Title",["Hi, I'm Fahad. This is Overseas Exchange. Buy gold and currencies from a Stellar wallet, and really own them."]),
("problem","The problem",[
 "Forex is the biggest market in the world. Over nine trillion dollars a day.",
 "But on chain, ninety-nine percent of stablecoin money is still US dollars.",
 "Other chains trade about sixteen million dollars a day of currencies and metals.",
 "Stellar trades about two hundred thousand.",
 "And the money is already here: over four hundred million USDC."]),
("solution","The solution",[
 "Others raise liquidity for a new exchange. But this is an engineering problem, not a liquidity problem.",
 "So we connect Stellar to markets that already exist. You pay in USDC, and own the real token."]),
("route","How it works",[
 "You sign once. We compare Stellar and Base, after every fee.",
 "If Stellar is better, it lands in your wallet.",
 "If not, Circle carries your dollars and order to Base."]),
("control","Who controls it",[
 "Who controls the money there? Only you.",
 "Our Stellar contract takes only orders you signed, and Circle confirms the wallet.",
 "Our Base contract checks that, and your account there has no key.",
 "Without your Stellar signature, it can't spend a cent."]),
("demo","Live demo",[
 (0.3,"Let me show you. I connect my Stellar wallet."),
 (3.4,"I have a hundred USDC, and nothing on Base."),
 (6.4,"First, euros. Stellar has the best price."),
 (9.6,"One signature, and the euros are mine."),
 (12.4,"Now gold. This one trades on Base, so the order goes there."),
 (16.9,"I still sign once, on Stellar. Circle moves the dollars, and Base buys the gold."),
 (22.6,"Here it is, in my own account on Base."),
 (26.0,"Only my Stellar wallet can move it."),
 (29.2,"So I sell it, with the same wallet."),
 (32.6,"And my dollars come home to Stellar.")]),
("chain","The proof",[
 "Check it yourself. Here's my order on Stellar, signed once.",
 "Twelve seconds later, the same order on Base. Twenty dollars in, gold out."]),
("inside","What's inside",[
 "And it's a full exchange. Market and limit orders, on both chains.",
 "Gold, six currencies and three treasuries. Bad prices get refused.",
 "And developers can build on all of it."]),
("new","Why forex belongs on Stellar",[
 "Why Stellar? Forex needs rules, and here they're built in.",
 "Real-world assets here grew from under one billion dollars to about six this year."]),
("proof","What works today",[
 "Buying, selling and refunds work today.",
 "We've tested with real gold markets, on a local copy of Base. Real money goes live after a security audit."]),
("close","How it earns, and close",[
 "Small Stellar orders are free. Then a tenth of a percent, and a fifth on Base.",
 "Ten percent of that sixteen million a day would earn us about a million dollars a year.",
 "And our fees come home to Stellar in USDC. When we earn, the network grows.",
 "Overseas Exchange. Stellar moves the world's money. Now it can trade it."])]
DEMO=37.0;END=180.0;n=lambda s:len(s.split());t=0;scenes=[]
other=sum(n(l) for i,_,L in S if i!="demo" for l in L);lines=sum(len(L) for i,_,L in S if i!="demo");GAP=.35  # a breath after each line
rate=other/(END-DEMO-GAP*lines)
for i,name,L in S:
    at=round(t,1);say=[]
    if i=="demo":
        say=[[round(t+a,1),l] for a,l in L];t+=DEMO
    else:
        for l in L: say.append([round(t+(.3 if not say else 0),1),l]);t+=n(l)/rate+GAP
    scenes.append({"id":i,"name":name,"at":at,"say":say})
pathlib.Path(__file__).with_name("script.json").write_text(json.dumps({"length":180,"scenes":scenes},indent=1,ensure_ascii=False))
if __name__=="__main__":
    print("words",sum(n(l[1]) for s in scenes for l in s["say"]),"speaking pace outside the demo, a minute:",round(rate*60))
    for s in scenes:
        print(s["id"],s["at"]);[print("  ",a,l[:60]) for a,l in s["say"]]
