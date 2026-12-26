"""The words of the pitch. Works out when each line is said and writes script.json."""
import json,pathlib
S=[("title","Title",[
 "Hi, I'm Fahad, and this is what we've built: Overseas Exchange.",
 "Buy gold and forex on Stellar, at the best price across chains."]),
("problem","The problem",[
 "Forex is the biggest market in the world. Over nine trillion dollars a day.",
 "It's moving on chain. Other chains trade about sixteen million dollars of currencies and gold a day.",
 "Stellar trades about two hundred thousand.",
 "But the money is here. Stellar already holds over four hundred million dollars in USDC.",
 "So the money is on Stellar, and the markets are on other chains."]),
("solution","The solution",[
 "Most would launch a new exchange, and raise liquidity from zero.",
 "But the liquidity already exists. Only the connection is missing, and that's an engineering problem.",
 "So Overseas is a cross-chain exchange. It connects Stellar to markets that already have liquidity, and you never leave Stellar."]),
("route","How it works",[
 "You sign once, and we compare prices across chains, after every fee.",
 "If Stellar is better, the token lands in your wallet.",
 "If not, Circle carries your dollars and order across.",
 "We start with Base, because gold, francs and pounds already trade there, for about two cents in network cost. More chains come next."]),
("control","Who controls it",[
 "Here's the hardest engineering part: one Stellar signature has to control an account on another chain.",
 "Since May, Stellar makes this possible. Our contract sends your dollars and signed order together.",
 "Circle takes them to Base, and proves which wallet sent them.",
 "Our Base contract checks that proof, and buys for your account.",
 "That account has no key. Without your Stellar signature, not even we can move it."]),
("demo","Live demo",[
 (0.4,"Let me show you. This is the Swap page, and I connect my Stellar wallet."),
 (6.0,"I have a hundred USDC, ready to trade."),
 (9.8,"First, twenty dollars of euros. We check both chains, and Stellar has the best price."),
 (17.0,"I sign once, and the euros are in my wallet."),
 (22.6,"Now gold. Its market is on Base, so that's where the order goes."),
 (30.2,"But I still sign once, on Stellar. Circle moves my dollars to Base, and our contract there buys the gold."),
 (38.8,"Here it is, in my own account on Base."),
 (43.4,"So now I hold euros on Stellar and gold on Base, and only my Stellar wallet can move them."),
 (51.4,"Let me sell the gold, with the same wallet."),
 (57.2,"It's sold on Base, and my dollars come home to Stellar.")]),
("chain","The proof",[
 "Check it yourself. Here's my order on Stellar, signed once.",
 "Twelve seconds later, the same order on Base. Twenty dollars in, gold out."]),
("new","Why forex belongs on Stellar",[
 "Why Stellar? Forex needs rules, and here they're built in.",
 "Real-world assets here grew from under one billion dollars to about six this year."]),
("proof","What works today",[
 "This is built, and it works today. Buying, selling and refunds.",
 "We've tested with real gold markets, on a local copy of Base. Real money goes live after a security audit."]),
("close","How it earns, and close",[
 "Small Stellar orders are free. Then a tenth of a percent, and a fifth on Base.",
 "Ten percent of that sixteen million a day would earn us about a million dollars a year.",
 "We'll bring our fees home to Stellar, so when we earn, the network grows.",
 "This is the working core. Next, we make it a full exchange.",
 "Overseas Exchange. Stellar moves the world's money. Now it can trade it."])]
DEMO=66.0;rate=157/60;GAP=.35  # words a second, and a breath after each line
n=lambda s:len(s.split());t=0;scenes=[]
for i,name,L in S:
    at=round(t,1);say=[]
    if i=="demo":
        say=[[round(t+a,1),l] for a,l in L];t+=DEMO
    else:
        for l in L: say.append([round(t+(.3 if not say else 0),1),l]);t+=n(l)/rate+GAP
    scenes.append({"id":i,"name":name,"at":at,"say":say})
pathlib.Path(__file__).with_name("script.json").write_text(json.dumps({"length":round(t+1.2,1),"scenes":scenes},indent=1,ensure_ascii=False))
if __name__=="__main__":
    print("words",sum(n(l[1]) for s in scenes for l in s["say"]),"length",round(t+1.2,1))
    for s in scenes:
        print(s["id"],s["at"]);[print("  ",a,l[:60]) for a,l in s["say"]]
