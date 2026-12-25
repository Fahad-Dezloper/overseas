"""The words of the pitch. Works out when each line is said and writes script.json."""
import json,pathlib
S=[("title","Title",["Hi, I'm Fahad. This is Overseas Exchange. Buy gold and foreign currencies from a Stellar wallet, and really own them."]),
("problem","The problem",[
 "Forex is the biggest market in the world. Over nine trillion dollars a day.",
 "But on chain, ninety-nine percent of stablecoin money is still US dollars.",
 "Other chains trade about sixteen million dollars a day of currencies and metals.",
 "Stellar, a network built to move money, trades about two hundred thousand.",
 "Yet over four hundred million USDC already sits here. The money is here. The markets are not."]),
("solution","The solution",[
 "Most people would launch an exchange, then go raise liquidity. But traders wait for liquidity, and liquidity waits for traders.",
 "We think it's an engineering problem, not a liquidity problem.",
 "So Overseas connects Stellar to markets that already exist. You pay in USDC, we find the best price, and you own the real token."]),
("route","How it works",[
 "You sign once. We compare Stellar and Base, after every fee.",
 "For a hundred dollars of euros, Stellar wins. For fifty thousand, Base gives about two hundred euros more.",
 "If Stellar is better, it lands in your wallet.",
 "If not, Circle carries your dollars and your order to Base, into an account only your wallet controls."]),
("demo","Live demo",[
 (0.3,"Let me show you. I connect my Stellar wallet."),
 (3.5,"I have a hundred USDC, and nothing on Base."),
 (6.7,"First, euros. It checks both chains, and Stellar wins."),
 (11.5,"One signature, and the euros are mine."),
 (14.9,"Now gold. This token has no market on Stellar, so the order goes to Base."),
 (20.2,"I still sign once, on Stellar. Circle moves the dollars, and Base buys the gold."),
 (26.8,"Here it is, in my own account on Base."),
 (31.3,"Only my Stellar wallet can move it. Not even we can."),
 (35.6,"So I sell it, with the same wallet."),
 (39.6,"And my dollars come home to Stellar. One wallet, both chains.")]),
("new","Why forex belongs on Stellar",[
 "Why Stellar? Forex needs rules, and here they're built into the network.",
 "Real-world assets here grew from under one billion dollars to about six, this year.",
 "Every trade starts on Stellar, and every sale brings the dollars back. When we grow, the network grows."]),
("proof","What works today",[
 "Buying, selling and refunds work today. Real money waits for one thing: a security audit."]),
("close","How it earns, and close",[
 "The business is simple. Small Stellar orders are free. Then we take a tenth of a percent, and a fifth on Base.",
 "Win a tenth of that sixteen million, and it's about a million dollars a year in fees.",
 "Gold is just the start. Overseas Exchange. The world's money, from one Stellar wallet."])]
DEMO=45.0;END=180.0;n=lambda s:len(s.split());t=0;scenes=[]
other=sum(n(l) for i,_,L in S if i!="demo" for l in L);lines=sum(len(L) for i,_,L in S if i!="demo");GAP=.45  # a breath after each line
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
