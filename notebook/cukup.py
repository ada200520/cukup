# %% [markdown]
# # Cukup: the models behind the bill
#
# **Cukup** ("enough" in Malay) helps rescuers in Malaysia get vet bills paid. A donor pool **guarantees** a bill on the day
# it is posted, so the clinic can treat the animal now. The crowd then pays the bill line by line, and the pool pays only what
# is still missing on the due date. A guarantee is only safe if we can forecast what the crowd will bring. That is the job
# of the models here.
#
# | # | Model | Question it answers | What the app does with it |
# |---|---|---|---|
# | 1 | Care model | How long will this animal wait for a home? | Shows the likely wait and food cost; moves animals facing a long wait up the queue |
# | 2 | Crowd model | What is the chance that strangers still give at least RM *c* before the due date? | Shows the forecast on every bill |
# | 3 | Underwriter | Which bills can the pool promise today without going broke? | The "Guaranteed" stamp |
# | 4 | Price check | Is this line far above the usual price? | Sends the bill to a person before it goes live |
# | 5 | Hand check | Does this mark look like a careless script? | The sponsor pays only for marks that pass |
#
# **Read this first: what is real and what is synthetic.** Model 1 uses the PetFinder.my Adoption Prediction columns. If that
# dataset is attached, the notebook finds it and trains on it. If not, it builds synthetic profiles with the same columns.
# The banner printed below says which one ran. There is no public log of rescue bills, donations or drawn marks, so
# models 2 to 5 are **always** trained on the documented synthetic logs below. Their scores show that the method works
# under the stated assumptions. They are not a forecast of what real donors will do. The numbers quoted in the text come from
# the run with the real pet file attached.

# %%
import os, json, glob, math, warnings, time
import numpy as np, pandas as pd
import matplotlib.pyplot as plt
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler, FunctionTransformer
from sklearn.model_selection import GroupKFold, KFold
from sklearn.metrics import cohen_kappa_score, log_loss, brier_score_loss, roc_auc_score
from sklearn.inspection import permutation_importance
from joblib import Parallel, delayed, parallel_config
from scipy import special
warnings.filterwarnings("ignore")
T0 = time.time()
SEED = 7
OUT = os.environ.get("CUKUP_OUT", "/kaggle/working" if os.path.isdir("/kaggle/working") else ".")
INPUT = os.environ.get("CUKUP_INPUT", "/kaggle/input")
METRICS = {}
WINE, PINE, PINK, YEL, GREY = "#6B1436", "#12583F", "#F3B9C6", "#F2C230", "#8A8387"
plt.rcParams.update({"figure.dpi": 110, "axes.spines.top": False, "axes.spines.right": False, "font.size": 9,
                     "axes.titleweight": "bold", "axes.titlelocation": "left"})

# %% [markdown]
# ## 1. Pet profiles
# The loader looks for `train.csv` with the Adoption Prediction columns anywhere under the input folder. The synthetic
# fallback uses the same column names and codes, so nothing else in the notebook changes when the real file is attached.
# Its class shares are set close to the real competition's; the effects inside it are our own assumptions.

# %%
NEED = ["Type","Age","Breed1","Breed2","Gender","Color2","Color3","MaturitySize","FurLength","Vaccinated","Dewormed",
        "Sterilized","Health","Quantity","Fee","RescuerID","VideoAmt","Description","PhotoAmt","AdoptionSpeed"]
WORDS = ("rescued found street shelter loving playful gentle needs home family kitten puppy vaccinated dewormed adopt please call "
         "friendly healthy active toilet trained quiet good with children cat dog indoor small sweet mother stray market rain injured "
         "recovering waiting forever serious adopters only spay neuter must").split()

def synthetic_pets(n=14993, seed=SEED):
    r = np.random.default_rng(seed)
    n_res = 7500
    size = np.minimum(r.pareto(1.15, n_res), 120) + 0.15
    res = r.choice(n_res, n, p=size/size.sum())
    res_eff = r.normal(0, .55, n_res)[res]
    cat = r.random(n) < .46
    age = np.clip(np.round(r.lognormal(1.25, 1.15, n)), 0, 200).astype(int)
    mixed = r.random(n) < .62
    d = pd.DataFrame({"Type": np.where(cat, 2, 1), "Age": age,
        "Breed1": np.where(mixed, np.where(cat, 266, 307), r.integers(1, 240, n)),
        "Breed2": np.where(r.random(n) < .28, r.integers(1, 300, n), 0),
        "Gender": r.choice([1,2,3], n, p=[.37,.48,.15]), "Color2": r.choice([0,2,3,5,7], n, p=[.3,.2,.2,.15,.15]),
        "Color3": r.choice([0,5,6,7], n, p=[.7,.1,.1,.1]), "MaturitySize": r.choice([1,2,3,4], n, p=[.22,.69,.085,.005]),
        "FurLength": r.choice([1,2,3], n, p=[.59,.35,.06]), "Vaccinated": r.choice([1,2,3], n, p=[.39,.48,.13]),
        "Dewormed": r.choice([1,2,3], n, p=[.56,.32,.12]), "Sterilized": r.choice([1,2,3], n, p=[.2,.67,.13]),
        "Health": r.choice([1,2,3], n, p=[.965,.032,.003]), "Quantity": 1 + r.geometric(.77, n) - 1,
        "Fee": np.where(r.random(n) < .84, 0, r.choice([50,100,150,200,300,500], n)),
        "RescuerID": [f"r{i:05d}" for i in res], "VideoAmt": (r.random(n) < .04).astype(int),
        "PhotoAmt": np.clip(r.negative_binomial(2, .34, n), 0, 30)})
    words = np.clip(r.lognormal(3.7, .85, n), 1, 900).astype(int)
    d["Description"] = [" ".join(r.choice(WORDS, w)) for w in words]
    z = (.62*np.tanh((age-5)/14) - .30*cat*(age < 5) - .10*np.log1p(d.PhotoAmt) + .42*(d.PhotoAmt == 0) + .24*mixed
         - .30*(d.FurLength == 3) - .16*(d.MaturitySize == 1) + .30*(d.Sterilized == 1) + .10*(d.Vaccinated == 1)
         + .28*(d.Health > 1) + .07*np.log1p(d.Fee)/3 - .10*np.log1p(words)/2 + .10*(d.Gender == 2) + .12*np.log(d.Quantity)
         + res_eff + r.normal(0, .82, n))
    cuts = np.quantile(z, np.cumsum([.027, .206, .269, .217]))
    d["AdoptionSpeed"] = np.searchsorted(cuts, z)
    return d

hits = [p for p in glob.glob(f"{INPUT}/**/train.csv", recursive=True) if set(NEED) <= set(pd.read_csv(p, nrows=2).columns)]
if hits:
    pets, SOURCE = pd.read_csv(hits[0]), "PetFinder.my Adoption Prediction (real)"
else:
    pets, SOURCE = synthetic_pets(), "SYNTHETIC profiles in the PetFinder.my schema"
pets["Description"] = pets["Description"].fillna("").astype(str)
METRICS["pet_source"] = SOURCE; METRICS["n_pets"] = len(pets)
print("="*78 + f"\nPET DATA: {SOURCE}, {len(pets):,} rows, {pets.RescuerID.nunique():,} rescuers\n" + "="*78)
print(pets.AdoptionSpeed.value_counts(normalize=True).sort_index().round(3).to_dict())

# %% [markdown]
# ## 2. Care model: how long will this animal wait?
# Target: `AdoptionSpeed`, five ordered classes (same day, first week, first month, 2 to 3 months, still waiting after 100 days).
#
# One rescuer often lists many animals with the same photos and text style. A random split would put them on both sides and
# flatter the score, so we **split by rescuer**. We print the random-split score too, to show the gap.

# %%
CARE_F = ["is_cat","age","mixed","second_breed","gender","n_colors","size","fur","vaccinated","dewormed","sterilized","health",
          "quantity","fee","photos","video","desc_words","rescuer_listings"]
def care_features(d):
    is_cat = (d.Type == 2).astype(int)
    mixed = np.where(is_cat == 1, d.Breed1.isin([264,265,266]), d.Breed1 == 307).astype(int)
    listings = d.groupby("RescuerID").RescuerID.transform("size")
    return pd.DataFrame({"is_cat": is_cat, "age": d.Age, "mixed": mixed, "second_breed": (d.Breed2 > 0).astype(int),
        "gender": d.Gender, "n_colors": 1 + (d.Color2 > 0) + (d.Color3 > 0), "size": d.MaturitySize, "fur": d.FurLength,
        "vaccinated": d.Vaccinated, "dewormed": d.Dewormed, "sterilized": d.Sterilized, "health": d.Health,
        "quantity": d.Quantity, "fee": d.Fee, "photos": d.PhotoAmt, "video": (d.VideoAmt > 0).astype(int),
        "desc_words": d.Description.str.split().str.len(), "rescuer_listings": listings})[CARE_F].astype(float)

Xc, yc, gc = care_features(pets), pets.AdoptionSpeed.values.astype(int), pets.RescuerID.values
K = 5
def new_care(): return HistGradientBoostingClassifier(max_iter=70, learning_rate=.06, max_leaf_nodes=12, min_samples_leaf=40,
                                                      l2_regularization=5, random_state=SEED)
SKEW = [CARE_F.index(c) for c in ["age","quantity","fee","photos","desc_words","rescuer_listings"]]
def _logskew(X): Z = np.array(X, float); Z[:,SKEW] = np.log1p(Z[:,SKEW]); return Z      # gives the linear baseline a fair chance
def new_logit(): return make_pipeline(FunctionTransformer(_logskew), StandardScaler(), LogisticRegression(max_iter=600, C=.3))
def oof(make, splits):
    P = np.zeros((len(Xc), K))
    for tr, te in splits: P[te] = make().fit(Xc.values[tr], yc[tr]).predict_proba(Xc.values[te])
    return P
def prior_oof(splits):
    P = np.zeros((len(Xc), K))
    for tr, te in splits: P[te] = np.bincount(yc[tr], minlength=K)/len(tr)
    return P
def rps(P, y): return float(np.mean(np.sum((np.cumsum(P,1)[:,:-1] - (y[:,None] <= np.arange(K-1)))**2, 1)))
def qwk(P, y):
    # expected class, cut so that predicted class shares match the actual shares (monotone, no per-row tuning)
    e = P @ np.arange(K); q = np.quantile(e, np.cumsum(np.bincount(y, minlength=K)/len(y))[:-1])
    return float(cohen_kappa_score(y, np.searchsorted(q, e), weights="quadratic"))
grp = list(GroupKFold(5).split(Xc, yc, gc)); rnd = list(KFold(5, shuffle=True, random_state=SEED).split(Xc))
P_prior, P_log, P_gbm, P_rnd = prior_oof(grp), oof(new_logit, grp), oof(new_care, grp), oof(new_care, rnd)
rows = []
for name, P in [("Class shares only (baseline)", P_prior), ("Logistic regression", P_log), ("Gradient boosting (used)", P_gbm),
                ("Gradient boosting, random split (leaky)", P_rnd)]:
    rows.append({"model": name, "QWK": 0. if P is P_prior else qwk(P, yc), "RPS (lower better)": rps(P, yc),
                 "log loss": log_loss(yc, P), "AUC wait>100 days": .5 if P is P_prior else roc_auc_score(yc == 4, P[:,4])})
care_tab = pd.DataFrame(rows).set_index("model").round(4); METRICS["care"] = care_tab.reset_index().to_dict("records")
care_tab

# %% [markdown]
# **Tried and left out.** Breed, state, main colour and "has a name" were tested with the same rescuer split (`care_extra_features.py`). The best of them, breed,
# moved the AUC from 0.762 to 0.764. That is not worth asking a rescuer in a hurry to pick one of 300 breeds.

# %% [markdown]
# **Error analysis.** We check calibration of the number the app acts on, P(wait > 100 days), and where the model does badly.

# %%
def calib(p, y, bins=10):
    idx = np.clip(np.searchsorted(np.quantile(p, np.linspace(0,1,bins+1)[1:-1]), p), 0, bins-1)
    t = pd.DataFrame({"p": p, "y": y, "b": idx}).groupby("b").agg(p=("p","mean"), y=("y","mean"), n=("y","size"))
    return t, float((t.n*(t.p-t.y).abs()).sum()/t.n.sum())
t, ece = calib(P_gbm[:,4], (yc == 4).astype(float)); METRICS["care_ece_long_wait"] = round(ece, 4)
imp = permutation_importance(new_care().fit(Xc.values[grp[0][0]], yc[grp[0][0]]), Xc.values[grp[0][1]], yc[grp[0][1]],
                             scoring="neg_log_loss", n_repeats=4, random_state=SEED).importances_mean
fig, ax = plt.subplots(1, 2, figsize=(9.5, 3.2))
ax[0].plot([0,.8],[0,.8], color=GREY, lw=1, ls="--"); ax[0].plot(t.p, t.y, "o-", color=WINE)
ax[0].set(title=f"Long wait: predicted vs actual (ECE {ece:.3f})", xlabel="predicted chance", ylabel="actual share")
o = np.argsort(imp)[-9:]; ax[1].barh([CARE_F[i] for i in o], imp[o], color=PINE)
ax[1].set(title="What the care model uses", xlabel="log loss added when shuffled"); plt.tight_layout(); plt.show()
seg = pd.DataFrame({"kind": np.where(Xc.is_cat == 1, "cat", "dog"),
                    "age": pd.cut(Xc.age, [-1,3,12,300], labels=["0-3 months","4-12 months","over 1 year"]).astype(str),
                    "rps": np.sum((np.cumsum(P_gbm,1)[:,:-1] - (yc[:,None] <= np.arange(K-1)))**2, 1),
                    "base": np.sum((np.cumsum(P_prior,1)[:,:-1] - (yc[:,None] <= np.arange(K-1)))**2, 1),
                    "pred_long": P_gbm[:,4], "actual_long": yc == 4})
g = seg.groupby(["kind","age"]).agg(n=("rps","size"), rps=("rps","mean"), base=("base","mean"),
                                    pred_long=("pred_long","mean"), actual_long=("actual_long","mean"))
g["skill vs baseline"] = 1 - g.rps/g.base; METRICS["care_segments"] = g.reset_index().round(3).to_dict("records")
g.round(3)

# %% [markdown]
# The model gives a **spread of waits**, not a date, and the app shows it that way. For the food line we need days, so each class
# gets a representative wait. The last class is open-ended ("no adoption after 100 days"); 180 days is our assumption.

# %%
CARE_DAYS = [0, 4, 19, 60, 180]          # days per class; the last is an assumption
FOOD_RM = {"dog": 5.0, "cat": 3.5}       # RM per day, assumption, editable in the app
care_model = new_care().fit(Xc.values, yc)
pets_p = P_gbm                            # out-of-fold, used below so later models never see an in-sample forecast

# %% [markdown]
# ## 3. Synthetic bill history
# 6,000 past rescue bills over 600 days. Each invented bill borrows a random animal from section 1 for its age, photos and species, so those are real when the real file is attached. The bill and the gifts are invented. Assumptions, all ours:
# - Bill size: lognormal, median about RM 420. Due in 10 to 30 days.
# - How much the crowd wants to give depends on the rescuer's reach (heavy-tailed), the animal's youth, photos, the kind of
#   problem, and a large random part that no feature can explain.
# - Gifts come as a daily count with a strong start, a slow middle and a small rise near the due date. Most are RM 10 to 50.
# - **Giving stops when a bill is full.** So history never shows how much more people would have given. That is censoring, and
#   the crowd model has to handle it.

# %%
KINDS = ["surgery","illness","sterilisation","checkup"]; KIND_FX = np.array([.42,.18,-.28,-.12]); H = 30
def simulate_bills(n=6000, days=600, seed=SEED, reach_shift=0., demand=1., drop=None):
    """demand scales giving from the first day. drop = (day, factor) scales it from that day of the calendar on."""
    r = np.random.default_rng(seed+100)
    i = r.integers(0, len(Xc), n); X = Xc.iloc[i].reset_index(drop=True)
    b = pd.DataFrame({"pet": i, "start": np.sort(r.integers(0, days, n)), "due": r.integers(10, H+1, n),
                      "kind": r.choice(4, n, p=[.24,.36,.28,.12])})
    b["total"] = np.round(np.exp(r.normal(np.array([6.75,6.15,5.7,5.1])[b.kind], .42)) / 5) * 5
    b["followers"] = np.maximum(1, np.round(np.exp(r.normal(5.2, 1.25, n)))).astype(int)
    b["photos"] = X.photos.astype(int); b["is_cat"] = X.is_cat.astype(int); b["age"] = X.age
    b["p_long"] = pets_p[i, 4]; b["wait_days"] = pets_p[i] @ np.array(CARE_DAYS)
    a = (-.35 + .33*(np.log(b.followers)-5.2) + .28*(b.age < 6) - .25*(b.age > 60) + .16*np.log1p(b.photos.clip(0,8)) + KIND_FX[b.kind]
         + r.normal(0, .55, n) + reach_shift)
    n_gifts = 10.5*np.exp(a)*demand
    t = np.arange(H)[None,:]; due = b.due.values[:,None]
    shape = np.exp(-t/3.5) + .16 + .30*np.exp(-(due-1-t)/1.6); shape = np.where(t < due, shape, 0); shape /= shape.sum(1, keepdims=True)
    if drop: shape = shape*np.where(b.start.values[:,None]+t >= drop[0], drop[1], 1)
    N = r.poisson(n_gifts.values[:,None]*shape)
    amt = np.array([5,10,20,30,50,100,200]); pa = np.array([.10,.27,.24,.13,.17,.07,.02])
    G = np.zeros((n, H))
    for k in range(H):
        m = N[:,k].max()
        if m: G[:,k] = (r.choice(amt, (n, m), p=pa) * (np.arange(m)[None,:] < N[:,k,None])).sum(1)
    return b, G, N
bills, G, N = simulate_bills()
organic = G.sum(1); closed_alone = organic >= bills.total
METRICS["bills"] = {"n": len(bills), "median_total": float(bills.total.median()), "closed_by_crowd_alone": round(float(closed_alone.mean()),3)}
print(f"{len(bills):,} bills, median RM {bills.total.median():.0f}; the crowd alone finishes {closed_alone.mean():.0%} of them")

# %% [markdown]
# ## 4. Crowd model: what will strangers still give?
# We need the whole curve P(future gifts ≥ RM *c*), not one number. Because giving stops at the gap, we never see future gifts above it.
# But for any *c* up to the gap, "did at least RM *c* arrive?" is **always known**. So we make *c* an input: each snapshot of a past
# bill is repeated with a few values of *c*, and one classifier learns the curve. A monotone constraint makes a larger *c* never more likely.
#
# Split by time: train on days 0 to 359, test on 480 to 599. Nothing is fitted on the days between, and bills still open at a boundary are left out of training.

# %%
CROWD_F = ["ask","days_left","elapsed","raised","gifts","raised_last3","followers","photos","is_cat","age","is_surgery","is_illness","total","pace_ratio"]
def crowd_row(b, raised, gifts, last3, t, ask):
    left = b.due.values - t; pace = np.where(t > 0, raised/np.maximum(t,1), 0)*left
    return np.column_stack([ask, left, np.broadcast_to(t, len(b)), raised, gifts, last3, b.followers, b.photos, b.is_cat, b.age, b.kind == 0, b.kind == 1,
                            b.total, (pace+1)/(ask+1)]).astype(float)
def snapshots(b, G, N, times=(0,1,3,6,10,15,20,25), asks=4, seed=0):
    r = np.random.default_rng(seed); Xs, ys, gap_s, ids = [], [], [], []
    G, N = G[b.index], N[b.index]
    for t in times:
        raised, gifts = G[:,:t].sum(1), N[:,:t].sum(1); last3 = G[:,max(0,t-3):t].sum(1); gap = b.total.values - raised
        ok = (b.due.values > t) & (gap > 0); fut = np.minimum(G[:,t:].sum(1), np.maximum(gap, 0))      # what a real log would show
        for a in range(asks):
            c = np.maximum(1, gap if a == 0 else gap*r.random(len(b)))
            Xs.append(crowd_row(b, raised, gifts, last3, t, c)[ok]); ys.append((fut >= c)[ok]); gap_s.append(np.full(ok.sum(), a == 0)); ids.append(b.index[ok])
    return np.vstack(Xs), np.concatenate(ys).astype(int), np.concatenate(gap_s), np.concatenate(ids)
end = bills.start + bills.due
tr_b, va_b, te_b = bills[end < 360], bills[(bills.start >= 360) & (end < 480)], bills[bills.start >= 480]
Xtr, ytr, _, _ = snapshots(tr_b, G, N); Xte, yte, full_te, id_te = snapshots(te_b, G, N, seed=1)
def new_crowd():
    mono = [0]*len(CROWD_F); mono[0] = -1; mono[-1] = 1        # P falls as ask rises, rises with pace
    return HistGradientBoostingClassifier(max_iter=130, learning_rate=.06, max_leaf_nodes=14, min_samples_leaf=60, l2_regularization=5,
                                          monotonic_cst=mono, random_state=SEED)
crowd = new_crowd().fit(Xtr, ytr)
def simple(X): return np.column_stack([np.log(X[:,-1]), X[:,1], np.log(X[:,0]/X[:,-2])])
pace = make_pipeline(StandardScaler(), LogisticRegression()).fit(simple(Xtr), ytr)
def logs(X): Z = X.copy(); Z[:,[0,3,4,5,6,7,9,12,13]] = np.log1p(Z[:,[0,3,4,5,6,7,9,12,13]]); return Z
logit = make_pipeline(FunctionTransformer(logs), StandardScaler(), LogisticRegression(max_iter=800)).fit(Xtr, ytr)
preds = {"Base rate (baseline)": np.full(len(yte), ytr.mean()), "Current pace only (baseline)": pace.predict_proba(simple(Xte))[:,1],
         "Logistic, all features": logit.predict_proba(Xte)[:,1], "Gradient boosting (used)": crowd.predict_proba(Xte)[:,1]}
rows = []
for k, p in preds.items():
    m0 = Xte[:,2] == 0
    rows.append({"model": k, "Brier": brier_score_loss(yte, p), "log loss": log_loss(yte, p), "AUC": roc_auc_score(yte, p) if p.std() else .5,
                 "Brier on day 0": brier_score_loss(yte[m0], p[m0]), "ECE": calib(p, yte)[1] if p.std() else abs(p.mean()-yte.mean())})
crowd_tab = pd.DataFrame(rows).set_index("model").round(4); METRICS["crowd"] = crowd_tab.reset_index().to_dict("records")
METRICS["crowd_split"] = {"train": len(tr_b), "tune": len(va_b), "test": len(te_b)}
crowd_tab

# %% [markdown]
# **A limit for very large bills.** The model has never seen a giant bill, and the forecast is a share of the gap. So without a limit a bill of a billion ringgit
# would "expect" millions from strangers. We add a hard limit: the chance that strangers bring more than a fixed amount is 0. The amount is the 99.5% point of what
# training bills received between the day they were posted and the due date. A bill with a smaller gap is not changed at all. The table shows one ordinary surgery bill at five sizes.

# %%
CROWD_MOST = float(np.quantile(np.minimum(G[tr_b.index].sum(1), tr_b.total), .995)); GRID = np.linspace(.1, 1, 10)          # GRID: the asks we forecast, as shares of the gap
def shortfall_from_curve(P, gap):
    # P[k] = chance that gifts reach GRID[k] of the gap; gifts taken as the middle of each step
    S = np.column_stack([np.ones(len(P)), np.minimum.accumulate(P, 1)]); mass = np.column_stack([S[:,:-1]-S[:,1:], S[:,-1]])
    miss = np.concatenate([1-(GRID-.05), [0.]])
    m = mass @ miss; v = mass @ miss**2 - m**2
    return m*gap, np.maximum(v, 0)*gap**2
def forecast(model, X, gap, most=None):
    """Expected shortfall, its variance, and the chance the crowd fills the gap. X: crowd_row() with ask = 0. Strangers never bring more than CROWD_MOST."""
    most = most or CROWD_MOST; reach = np.minimum(gap, most); A = np.repeat(X, len(GRID), 0); A[:,0] = np.maximum(1, np.outer(reach, GRID)).ravel(); A[:,-1] /= A[:,0]+1
    P = model.predict_proba(A)[:,1].reshape(len(X), -1); m, v = shortfall_from_curve(P, reach)
    return gap-reach+m, v, np.where(gap > most, 0., P[:,-1])
over = Xte[:,0] > CROWD_MOST; p_ = preds["Gradient boosting (used)"]; rows = []
row1 = np.array([[0,21,0,0,0,0,180,4,0,12,1,0,0,1.]])                             # an ordinary surgery bill on day 0, 21 days left, 180 followers
for rm in (400,900,3000,19000,1e9):
    row1[0,CROWD_F.index("total")] = rm; (a,), _, (pa,) = forecast(crowd, row1, np.array([rm]), 1e18); (b_,), _, (pb,) = forecast(crowd, row1, np.array([rm]))
    rows.append({"bill, RM": f"{rm:,.0f}", "expected from strangers, no limit": round(rm-a), "with the limit": round(rm-b_), "chance to fill it, no limit": round(float(pa),3), "chance with the limit": round(float(pb),3)})
METRICS["crowd_most"] = {"RM": CROWD_MOST, "share_of_bills_above": round(float((bills.total > CROWD_MOST).mean()),4), "test_asks_above": int(over.sum()), "of": len(over), "arrived": round(float(yte[over].mean()),4), "model_said": round(float(p_[over].mean()),4),
    "brier_above_no_limit": round(float(brier_score_loss(yte[over], p_[over])),4), "brier_above_with_limit": round(float(brier_score_loss(yte[over], np.zeros(over.sum()))),4), "examples": rows}
print(f"limit: RM {CROWD_MOST:,.0f}. Test asks above it: {over.sum()} of {len(over):,}. That much did arrive in {yte[over].mean():.1%} of them; the model alone said {p_[over].mean():.1%}. Brier there {METRICS['crowd_most']['brier_above_no_limit']} without the limit, {METRICS['crowd_most']['brier_above_with_limit']} with it.")
pd.DataFrame(rows).set_index("bill, RM")

# %% [markdown]
# The limit is there for safety, not for accuracy. On the few test asks above it the error is slightly higher with the limit (0.024 against 0.021), because 2.4% of those amounts did arrive.
# We accept that. If the pool expects too little from strangers it says fewer yeses. If it expects too much it can break a promise.

# %%
# Error bars: resample whole bills, because snapshots of one bill are not independent.
r = np.random.default_rng(1); u = np.unique(id_te); pos = {b_: np.where(id_te == b_)[0] for b_ in u}; diff = []
e_new, e_log, e_pace = [(preds[k]-yte)**2 for k in ["Gradient boosting (used)","Logistic, all features","Current pace only (baseline)"]]
for _ in range(400):
    ix = np.concatenate([pos[b_] for b_ in r.choice(u, len(u))]); diff.append((e_new[ix].mean()-e_pace[ix].mean(), e_new[ix].mean()-e_log[ix].mean()))
ci = np.percentile(np.array(diff), [2.5, 97.5], axis=0).round(4)
METRICS["crowd_ci"] = {"vs_pace": ci[:,0].tolist(), "vs_logistic": ci[:,1].tolist()}
print("Brier change, 95% interval. vs pace only:", ci[:,0], "| vs logistic:", ci[:,1])
P = preds["Gradient boosting (used)"]; t, ece = calib(P, yte)
fig, ax = plt.subplots(1, 2, figsize=(9.5, 3.2))
ax[0].plot([0,1],[0,1], color=GREY, lw=1, ls="--"); ax[0].plot(t.p, t.y, "o-", color=WINE); ax[0].set(title=f"Crowd model on later bills (ECE {ece:.3f})", xlabel="predicted chance", ylabel="actual share")
el = Xte[:,2]
for k, c in [("Current pace only (baseline)", GREY), ("Gradient boosting (used)", WINE)]:
    ax[1].plot(sorted(set(el)), [brier_score_loss(yte[el == e], preds[k][el == e]) for e in sorted(set(el))], "o-", color=c, label=k)
ax[1].set(title="Error by day of the campaign", xlabel="days since posted", ylabel="Brier"); ax[1].legend(frameon=False); plt.tight_layout(); plt.show()

# %% [markdown]
# ## 5. The underwriter: which bills can the pool promise today?
# From the curve we get each bill's **expected shortfall**: the part of the gap the crowd is not expected to bring, and its variance.
# Each day the pool gets a fixed inflow from monthly plans, and then:
#
# 1. runs a **solvency ladder**: for every day from the due date of the new bill on, the shortfalls expected to fall due by then (plus *z* standard deviations and a
#    15% shared-shock margin) must fit inside today's cash plus 80% of the plan income due by that day. **The margin has a ceiling:** it never
#    asks for more than the full unpaid amount of those bills, because that is the most the pool could owe;
# 2. ranks open bills by (chance the crowd fails + *lambda*) ÷ (expected shortfall + RM 15). *lambda* is the worth of an early yes for a bill
#    the crowd would have finished anyway. An animal with a high chance of a long wait (care model) counts **1.5 times**, because plain
#    ranking favours the easy cases;
# 3. promises bills while the ladder holds. If a clinic has ticked "cannot wait two weeks", that bill is looked at before the others (tested below, under "Urgent animals first").
#    If the pool cannot promise it whole, it can promise the first RM 100 (tested under "The first part, now");
# 4. on a bill's last day, if it was never promised, the pool still pays what is missing **when the ladder holds without that cash**.
#
# On the due date the pool pays the real shortfall of each promised bill. If it cannot, that is a **broken promise**, which must almost never happen.
#
# **What earlier versions got wrong.** The first version had no ceiling, and its *z* of 10 was tuned on markets of 1,200 bills. For a pool with eight open bills that margin
# was larger than everything the pool could owe, so a rule with no model promised more clinics than ours. A first pool at PetFinder.my would hold tens of bills, not
# 1,200. So we tune for a **pilot**: 80 bills over 120 days, with the inflow and the starting cash cut in the same proportion. The pilot pool starts with RM 100 and gets RM 10 a day.
# The second version allowed 0.5% of *promises* to break, and that picked *z* = 2. A review showed what this means for one pool: about 1 pilot pool in 10 would break a promise within
# four months. We then changed the rule, and drew **all test markets again with new seeds**.
#
# **The rule for the safety margin.** We set the 2% limit after that review, which had shown about 9% of pools for *z* = 2 and about 1% for *z* = 3 on other markets. One broken promise can cost a small charity the trust of its clinics. So we count pools, not promises:
# 1. on development markets, at most 2% of **pools** may break any promise during the market;
# 2. among the settings that pass, all within 1 point of the fastest count as equal (fastest: most clinics with a yes within 2 days);
# 3. among those we take the one that saves the most bills;
# 4. if bills saved cannot be told apart either, the larger development markets (200, 400 and 1,200 bills) decide, by the same steps.
#
# Rules compared, with the same bills, same crowd gifts, same inflow and the same ladder:
# - **Grant on day 0:** pay the full gap now, smallest bills first. The crowd has nothing left to pay, so its money is lost to this bill.
# - **Finish at the deadline:** wait until the due date and pay the smallest leftover gaps. No forecast needed. Strong on cash, but every clinic waits.
# - **Full reserve:** promise on day 0, but hold 100% of the gap. Safe, no model.
# - **Average reserve:** promise on day 0 and hold the average shortfall share of past bills. No model. Same ceiling, and its *z* is tuned by the same rule at each size.
# - **Cukup:** the models above. **Perfect foresight:** the same ranking when the future is known. It shows how fast a yes could be, not how many bills could be saved.
#
# Full reserve and average reserve are run **with and without** the last-day step. The rule above picks the better version of each at each size. The better full reserve is our **main rival**.

# %%
def precompute(b, G, N, model, goal=None):
    """Forecasts for every bill on every day it is open, in one big prediction. goal: for each bill, the amount to reach. Without it, the whole bill."""
    goal = b.total.values if goal is None else goal; Gb, Nb = G[b.index], N[b.index]; F = np.zeros((3, len(b), H)); X, at, day = [], [], []
    for t in range(H):
        raised = Gb[:,:t].sum(1); ok = np.where((b.due.values > t) & (raised < goal))[0]
        if len(ok): X.append(crowd_row(b.iloc[ok], raised[ok], Nb[ok][:,:t].sum(1), Gb[ok][:,max(0,t-3):t].sum(1), t, np.zeros(len(ok)))); at.append(ok); day.append(np.full(len(ok), t))
    X, at, day = np.vstack(X), np.concatenate(at), np.concatenate(day)
    F[:,at,day] = forecast(model, X, goal[at]-X[:,3]); return F

def ladder(pm, pv, pgap, pleft, cash, inflow, inflow_days):
    """What the promised bills could cost by each day (expected shortfall, variance, full unpaid amount), and the money that will be there."""
    M, V, C = [np.cumsum(np.bincount(pleft, x, H+1).astype(float)) for x in (pm, pv, pgap)]
    return M, V, C, cash + .8*inflow*np.maximum(0, np.minimum(np.arange(H+1)-1, inflow_days))
def need(M, V, C, z, shock): return np.minimum(M*(1+shock) + z*np.sqrt(np.maximum(V, 0)), C)          # the pool can never owe more than C
def lent_out(loan, left): return loan.sum()-np.cumsum(np.bincount(left, loan, H+1))    # deposits still lent on each future day; a loan ends on its bill's due date
def underwrite(m, v, gap, fail, is_long, left, pm, pv, pgap, pleft, cash, inflow, inflow_days, z, shock=.15, long_w=.5, lam=.5, urgent=None, loan=None, ploan=None, part=None):
    """Which open bills to promise today. m, v, gap: expected shortfall, variance, unpaid amount; left: days to due date; p*: bills already promised.
    urgent: optional yes or no for each open bill; the yes bills are looked at first. loan, ploan: optional, used only in the test "What the clinic signs":
    what the pool would lend to each open bill today, and what each promised bill has on loan. Returns positions in the order they were accepted. The app has the same function in JavaScript (without loans), tested against this one.
    part: optional, for the rule "The first part, now": (m1, v1, gap1, held, at_once). For each open bill the same three numbers for its first part (gap1 = 0: it needs none), and whether the pool has promised that part
    already; then it is among p* too. at_once: a part has its turn right after its own bill, not after all whole bills. With it we return two lists: the bills promised whole, and the bills whose first part is promised."""
    M, V, C, fund = ladder(pm, pv, pgap, pleft, cash, inflow, inflow_days); out, parts, later = [], [], []; on = np.arange(H+1) >= left[:,None]; whole = m, v, gap
    alone = ((need(M+m[:,None], V+v[:,None], C+gap[:,None], z, shock) <= fund+1e-9) | ~on).all(1)      # what does not fit now cannot fit after others are added
    if loan is not None:                                                                  # a loan is money gone from today until the due date
        fund = fund-lent_out(ploan, pleft); alone = ((need(M+m[:,None], V+v[:,None], C+gap[:,None], z, shock) <= fund+1e-9) | ~on).all(1) & ((need(M, V, C, z, shock)+loan[:,None] <= fund+1e-9) | on | (loan[:,None] <= 0)).all(1)
    if part is not None: *first, held, at_once = part; whole = [x-held*y for x, y in zip(whole, first)]; alone = np.ones(len(m), bool)      # a part promised before is taken out before the whole bill is tried
    if not alone.any(): return out
    order = np.argsort(-(fail+lam)*(1+long_w*is_long)/(m+15.), kind="stable")             # RM 15 stops tiny bills from dominating
    if urgent is not None: order = order[np.argsort(~np.asarray(urgent, bool)[order], kind="stable")]      # urgent bills first, each group in the same order as before
    def take(k, what):                                                                    # promise it if every later day still holds
        d = left[k]; new = [x[d:]+y[k] for x, y in zip((M,V,C), what)]; ok = (need(*new, z, shock) <= fund[d:]+1e-9).all()
        if ok: M[d:], V[d:], C[d:] = new
        return ok
    for k in order:
        lends = loan is not None and loan[k] > 0; d = left[k]
        if alone[k] and not (lends and (need(M[:d], V[:d], C[:d], z, shock)+loan[k] > fund[:d]+1e-9).any()) and take(k, whole):
            out.append(int(k))
            if loan is not None: fund[:d] -= loan[k]
        elif part is not None and first[2][k] > 0 and not held[k]:
            if not at_once: later.append(int(k))
            elif take(k, first): parts.append(int(k))
    parts += [k for k in later if take(k, first)]
    return out if part is None else (out, parts)

# %% [markdown]
# **The suggested gift.** The app also tells a donor when a small gift would get **another** clinic its yes today. A gift on a promised bill means the pool has to keep less ready for it, and that can
# make room for a bill that is waiting. This is the only case the app offers, so it is the only case we count here. `smallest_gift` tries each amount on a short list on each promised bill,
# forecasts again as if that gift had arrived, and asks the ladder. It names an amount only if that gift **and every larger one on the list** (up to the gap) works, so choosing a larger gift from the list never undoes it.

# %%
GIFTS = np.array([5,10,15,20,25,30,40,50])
def smallest_gift(model, X, m, v, gap, left, promised, cash, inflow, inflow_days, z, shock):
    """For each open bill, the suggested gift, or inf if none works. Called after today's promises, so without a gift no waiting bill fits."""
    out, pr, w = np.full(len(gap), np.inf), np.where(promised)[0], ~promised
    if not len(pr) or not w.any(): return out
    n, k = len(pr), len(GIFTS); a = np.minimum(GIFTS, gap[pr,None]).ravel(); Y = np.repeat(X[pr], k, 0)
    Y[:,3] += a; Y[:,4] += 1; Y[:,5] += a; Y[:,-1] = np.where(Y[:,2] > 0, Y[:,3]/np.maximum(Y[:,2],1), 0)*Y[:,1] + 1
    m2, v2, _ = forecast(model, Y, np.repeat(gap[pr], k)-a); after = m2, v2, np.repeat(gap[pr], k)-a
    *load, fund = ladder(m[pr], v[pr], gap[pr], left[pr], cash, inflow, inflow_days); days = np.arange(H+1)
    own, on = days >= np.repeat(left[pr], k)[:,None], days >= left[w][:,None]                         # the days each bill counts
    M, V, C = [(l + (x2-np.repeat(x[pr], k))[:,None]*own)[:,None] + x[w][:,None]*on for l, x2, x in zip(load, after, (m,v,gap))]        # after gift i, with waiting bill j added
    works = ((need(M, np.maximum(V,0), C, z, shock) <= fund+1e-9) | ~on).all(-1).any(-1).reshape(n, k); offer = GIFTS <= gap[pr,None]
    ok = np.logical_and.accumulate((works | ~offer)[:,::-1], 1)[:,::-1] & offer                         # and so does every larger gift that fits the gap
    out[pr] = np.where(ok.any(1), GIFTS[ok.argmax(1)], np.inf); return out

# %%
def run_pool(b, G, policy, F=None, inflow=150., start_cash=1500., z=2., shock=.15, long_w=.5, lam=.5, avg_short=.45, finish=True, cap=True,
             crowd_after=1., extra=0., live=None, place=None, gifts=(), seed=0, log=None, urgent=None, urgent_first=True, terms=None, part=None):
    """Day-by-day pool. F: forecasts made in advance. live = (model, N): forecast each day from what has really arrived, needed once something
    changes the gifts. crowd_after scales crowd gifts after a promise; extra adds a share of normal gifts to every bill; `gifts` are small daily gifts,
    put on a bill by the rule `place`, after which the pool looks again. urgent: yes or no for each bill. These bills go first in the queue and are
    counted on their own; with urgent_first=False they are only counted. terms: only for the test "What the clinic signs". A dict with deposit (share of the bill the
    clinic gets on the day of the yes), pot (True: the deposits come from a separate pot, and we only measure how big it must be), counted (True: the rule knows about the loans),
    dies (for each bill nan, or the moment the animal dies: 0 = day of the yes, 1 = due date) and grows (for each bill, the share by which it ends above the confirmed amount).
    part: only for the rule "The first part, now", with forecasts made in advance and without terms or extra gifts. A dict with rm (the size of the first part), F (forecasts for that amount)
    and tried ("at once", "after the whole bills", or None: we only count when the first part of an urgent bill was safe). With count_more, a few more counts are returned:
    saved bills of each group, and for the part promises the days until the due date and what the crowd model said about the whole bill."""
    Gb = G[b.index]; n = len(b); row = np.arange(n); s = b.start.values - b.start.min(); due = b.due.values; tot = b.total.values
    long_ = b.p_long.values >= .4; r = np.random.default_rng(seed)
    raised = np.zeros(n); state = np.zeros(n, int)     # 0 open, 1 promised, 2 paid in full, 3 failed, 4 broken promise
    ok_day = np.full(n, np.nan); by_pool = np.zeros(n); made = np.zeros(n, bool); cash = start_cash; late = worst = 0.; placed = followed = 0
    m, v, fail = np.zeros(n), np.zeros(n), np.ones(n)  # this morning's forecast of each bill
    T_ = terms or {}; dep, counted, dies = T_.get("deposit",0.)*tot, T_.get("counted",False), T_.get("dies"); lent, dead = np.zeros(n), np.full(n, np.inf); asked = unpaid = loans = 0; dep_short = most_lent = rm_lent = rm_ready = 0.
    first = np.where(urgent, np.minimum(part["rm"], tot), 0.) if part else np.zeros(n); held = np.zeros(n, bool); m1, v1, by_part = np.zeros((3,n)); part_day, reached, odds = np.full((3,n), np.nan); ready = 0.      # held: the pool has promised the first part
    if policy in ("full","oracle"): z = shock = 0
    if policy != "cukup": long_w = 0
    finish = finish and policy in ("full","average","cukup")
    if live: X0, Nb, got, cnt = crowd_row(b, np.zeros(n), np.zeros(n), np.zeros(n), 0, np.zeros(n)), live[1][b.index], np.zeros((n,H+3)), np.zeros(n)
    def rows(i):                                       # crowd model inputs from what has really arrived; got[:,k+3] is day k
        X, k = X0[i].copy(), t[i]; X[:,1], X[:,2], X[:,3], X[:,4] = due[i]-k, k, raised[i], cnt[i]
        X[:,5] = got[i,k]+got[i,k+1]+got[i,k+2]+got[i,k+3]; X[:,-1] = np.where(k > 0, raised[i]/np.maximum(k,1), 0)*(due[i]-k) + 1; return X
    def look(i):
        gap = tot[i]-raised[i]
        if policy == "cukup": m[i], v[i], p = forecast(live[0], rows(i), gap) if live else F[:,i,t[i]]; fail[i] = 1-p
        if policy == "average": m[i], v[i] = gap*avg_short, (gap*.35)**2
        if policy == "full": m[i] = gap
        if policy == "oracle": m[i] = np.maximum(0, gap - np.array([Gb[j,t[j]:].sum() for j in i])); fail[i] = m[i] > 0
        if part: m1[i], v1[i], _ = part["F"][:,i,t[i]]
        if dies is not None: k = i[t[i] >= dead[i]]; m[k], v[k], fail[k] = tot[k]-raised[k], 0, 1      # nobody gives any more, so the pool expects to pay all that is missing
    def owed(i): return tot[i]-raised[i] if cap else np.full(len(i), 1e9)
    def owed1(i): return np.maximum(0, first[i]-raised[i])                             # what is still missing for the first part
    def booked(pr, but=-1):                                                            # everything in the ladder: whole promises, and first parts that gifts have not covered yet
        k = np.where(live_ & held & (state == 0) & (raised < first) & (row != but))[0]; return [np.concatenate(x) for x in ((m[pr],m1[k]), (v[pr],v1[k]), (owed(pr),owed1(k)), ((due-t)[pr],(due-t)[k]))]
    def loan(i): return np.maximum(0, dep[i]-raised[i])                                # the part of the deposit that the bill's own gifts do not cover
    def pay_deposits(i, today):
        nonlocal cash, asked, unpaid, dep_short, loans, rm_lent, rm_ready
        for j in i:
            want = loan(j)-lent[j]; x = min(want, cash); lent[j] += x; cash -= x
            if today: asked += 1; unpaid += want-x > 1e-9; dep_short = max(dep_short, want-x)
            if today and want > 0: loans += 1; rm_lent += want; rm_ready += float(need(m[j], v[j], tot[j]-raised[j], z, shock))      # what the rule keeps ready for this bill in any case
    def promise():
        nonlocal most_lent, ready
        op, pr = [np.where(live_ & (state == k))[0] for k in (0,1)]; left = due-t
        if len(op):
            k = underwrite(m[op], v[op], owed(op), fail[op], long_[op], left[op], *booked(pr), cash+lent.sum(), inflow, s.max()-1-day, z, shock, long_w, lam, urgent[op] if urgent is not None and urgent_first else None, *((loan(op), loan(pr)) if counted else ()),
                           part=(m1[op], v1[op], owed1(op), held[op], part["tried"] == "at once") if part and part["tried"] else None)
            if part and part["tried"]: k, j = k; j = op[j]; held[j] = True; part_day[j] = t[j]; odds[j] = 1-fail[j]; ready += sum(float(need(m1[i], v1[i], owed1(i), z, shock)) for i in j)
            k = op[k]; state[k] = 1; made[k] = True; ok_day[k] = t[k]; held[k] = False                    # a whole promise takes the place of the part
            if dies is not None: d_ = k[~np.isnan(dies[k])]; dead[d_] = t[d_]+np.floor(dies[d_]*left[d_])
            if terms: most_lent = max(most_lent, loan(np.where(live_ & (state == 1))[0]).sum())
            if terms and not T_.get("pot"): pay_deposits(k, True)
    def suggest(i): return smallest_gift(live[0], rows(i), m[i], v[i], owed(i), (due-t)[i], state[i] == 1, cash, inflow, s.max()-1-day, z, shock)
    for day in range(int((s+due).max())+1):
        cash += inflow if day < s.max() else 0
        t = day - s; live_ = (t >= 0) & (t < due) & (state < 2); idx = np.where(live_)[0]
        if len(idx):
            if policy == "grant":
                for i in idx[np.argsort((tot-raised)[idx])]:
                    if t[i] == 0 and tot[i]-raised[i] <= cash: by_pool[i] = tot[i]-raised[i]; cash -= by_pool[i]; raised[i] = tot[i]; state[i] = 2; ok_day[i] = 0
            elif policy in ("full","average","cukup","oracle"):
                if terms and not T_.get("pot"): pay_deposits(idx[state[idx] == 1], False)            # deposits that were not paid in full on their day come first
                look(idx); promise()
            if log is not None: log.append((state[idx] == 1, suggest(idx)))
        for rm in gifts if day < s.max() else ():
            i = np.where(live_ & (state < 2))[0]; gap = (tot-raised)[i]
            if place == "pool" or not len(i): cash += rm
            else:
                k = near = np.argmin(gap)
                if place == "random": k = r.integers(len(i))
                if place == "emptiest": k = np.argmin(raised[i]/tot[i])
                if place == "waiting" and (state[i] == 0).any(): k = np.argmin(np.where(state[i] == 0, gap, np.inf))
                if place == "cukup": a = suggest(i); hit = a.min() <= rm; k = np.lexsort((gap, a))[0] if hit else near; placed += 1; followed += hit
                i = i[[k]]; give = min(rm, gap[k]); cash += rm-give; raised[i] += give; got[i,t[i]+3] += give; cnt[i] += 1       # anything left over goes to the pool
                if give == gap[k]: ok_day[i] = t[i] if state[i[0]] == 0 else ok_day[i]; state[i] = 2
                else: look(i)
            promise()
        # crowd gives, stops at full
        live_ &= state < 2; c = np.clip(t,0,H-1); g_today = np.where(live_, Gb[row,c]*(np.where(state == 1, crowd_after, 1)+extra), 0)
        if dies is not None: g_today = np.where(t >= dead, 0, g_today)
        g_today = np.minimum(tot-raised, g_today); raised = raised+g_today
        if terms: back = np.maximum(0, lent-np.maximum(0, dep-raised)); lent = lent-back; cash += back.sum()      # gifts to a bill pay its own loan back first
        if live: got[row,c+3] += g_today; cnt += np.where(live_, Nb[row,c], 0)
        reached[live_ & (raised >= first) & np.isnan(reached)] = day+1
        full = live_ & (raised >= tot); ok_day[full & (state == 0)] = t[full & (state == 0)]+1; state[full] = 2
        fin = np.where(live_ & (state < 2) & (t == due-1))[0]
        m1[fin], v1[fin] = owed1(fin), 0                                          # on the due date a first part is no forecast any more
        for i in fin[np.lexsort((tot[fin]-raised[fin], state[fin] != 1))]:       # promised bills first, then the smallest gaps
            short = tot[i]-raised[i]; rest = short-lent[i]; pay = rest <= cash                # what is on loan has reached the clinic already
            if state[i] == 0 and policy != "deadline":                            # last-day step: only if every promise stays safe
                pr = np.where(live_ & (state == 1) & (t < due-1))[0]
                *load, fund = ladder(*booked(pr, i), cash+lent.sum()-short, inflow, s.max()-1-day)
                if counted: fund = fund-lent_out(loan(pr), (due-t)[pr])
                pay = finish and pay and (need(*load, z, shock) <= fund+1e-9).all()
            if pay: cash -= rest; lent[i] = 0; by_pool[i] = short; raised[i] = tot[i]; ok_day[i] = ok_day[i] if state[i] == 1 else due[i]; state[i] = 2
            elif state[i] == 1: late += rest-cash; worst = max(worst, rest-cash); by_pool[i] = lent[i]+cash; raised[i] += lent[i]+cash; cash = 0.; lent[i] = 0; state[i] = 4
            elif held[i]:                                                         # the bill is not finished, but the first part was promised
                x = min(owed1(i), cash); miss = owed1(i)-x; cash -= x; by_pool[i] = by_part[i] = x; raised[i] += x; late += miss; worst = max(worst, miss); state[i] = 4 if miss > 0 else 3
            else: state[i] = 3
    safe = np.fmin(np.fmin(part_day, reached-s), ok_day); had = ~np.isnan(part_day)                         # the first day on which the first part was safe
    alone = Gb.sum(1) >= tot; saved = (state == 2) & ~alone
    if terms: more = np.where(np.isnan(ok_day), 0, T_.get("grows", np.zeros(n))*tot)                 # above the confirmed amount, on bills whose clinic had a yes
    return {"bills paid in full": (state == 2).mean(), "clinic has a yes in 2 days": (ok_day <= 2).mean(), "RM from crowd": (raised-by_pool).sum(),
            "RM from pool": by_pool.sum(), "treatment paid per pool RM": tot[(state == 2) & (by_pool > 0)].sum()/max(by_pool.sum(),1),
            "saved (crowd alone would fail)": int(saved.sum()), "saved per 100 bills": 100*saved.mean(), "promises made": int(made.sum()), "promises broken": int((state == 4).sum()), "RM short": late, "largest RM short": worst, "gifts placed": placed, "gifts that followed a suggestion": followed,
            "long-wait animals saved": int((saved & long_).sum()), "cash left": cash, **({} if urgent is None else {"urgent bills": int(urgent.sum()), **{f"{who}, yes in {d_} days": int((ok_day[k] <= d_).sum()) for who, k in (("urgent",urgent), ("others",~urgent)) for d_ in (2,14)}}),
            **({} if not part else {**{f"first part safe in {d_} days": int((safe[urgent] <= d_).sum()) for d_ in (2,14)}, "parts promised": int(had.sum()), "parts, whole bill promised later": int((had & made).sum()), "parts, bill paid in full": int((had & (state == 2)).sum()),
               "parts, pool paid it": int((by_part > 0).sum()), "RM from pool to parts": by_part.sum(), "RM kept ready for parts": ready, "parts broken": int((had & ~made & (state == 4)).sum())}),
            **({} if not (part and part.get("count_more")) else {"urgent bills saved": int(saved[urgent].sum()), "other bills saved": int(saved[~urgent].sum()), "parts, days until the due date": float((due-part_day)[had].sum()), "parts, never finished, first part all from gifts": int((had & (state == 3) & (by_part == 0)).sum()),
               "RM of gifts left on bills never full": float(np.maximum(0, raised-by_pool-first)[state >= 3].sum()), "RM that came into the pool": float(cash+by_pool.sum()),
               **{f"parts, chance that strangers finish the bill under {q}%": int((odds[had] < q/100).sum()) for q in (1,10)}}),
            **({} if not terms else {"deposits asked": asked, "deposits not paid in full that day": unpaid, "largest RM short on a deposit": dep_short, "most RM on loan at once": most_lent, "yeses that needed a loan": loans, "RM lent for them": rm_lent, "RM kept ready for them": rm_ready, "animals that died": int(np.isfinite(dead).sum()),
               "bills that grew": int((more > 0).sum()), "RM above the confirmed amount": more.sum(), "RM of it strangers could still cover": np.minimum(more, np.maximum(0, Gb.sum(1)-tot)).sum()})}
def table(d, by):
    """Averages over markets. Broken promises are counted against promises made by the pool, all markets together."""
    t = d.groupby(by, sort=False).mean(numeric_only=True); t["promises broken %"] = 100*t["promises broken"]/t["promises made"].clip(lower=1e-9)
    t["pools with a broken promise %"] = 100*d.assign(any_=d["promises broken"] > 0).groupby(by, sort=False)["any_"].mean(); t["largest RM short"] = d.groupby(by, sort=False)["largest RM short"].max(); return t

# %%
SIZES = {"pilot": 80, "200": 200, "400": 400, "large": 1200}                      # bills over 120 days; the money grows in the same proportion
def market(seed, size, **sim_kw): return simulate_bills(SIZES[size], 120, seed=seed, **sim_kw)
def pool_of(size): return {"inflow": SIZES[size]/8, "start_cash": SIZES[size]*1.25}
def pmap(f, items):                                                              # same answers, sooner; never more than 4 cores
    with parallel_config("loky", inner_max_num_threads=1): return [x for part in Parallel(min(4, os.cpu_count() or 1))(delayed(f)(i) for i in items) for x in part]
YES, SAVED, POOLS = "clinic has a yes in 2 days", "saved per 100 bills", "pools with a broken promise %"
def boot(x, f=lambda x: x.mean(0), n=2000):
    """5 to 95% range of f when whole markets are drawn again."""
    x = np.asarray(x); r = np.random.default_rng(11); return np.percentile([f(x[r.integers(0, len(x), len(x))]) for _ in range(n)], [5,95])
avg_short = float(np.maximum(0, tr_b.total - np.array(G[tr_b.index].sum(1))).sum()/tr_b.total.sum())
# Development markets come from the same simulator and are never used again below. The rules with no model get the same tuning.
DEV = {"pilot": range(7000,7600), "200": range(6000,6100), "400": range(6200,6260), "large": range(5000,5020)}
SETTINGS = [("full",s_,0.,0.) for s_ in (True,False)] + [("average",s_,0.,z_) for s_ in (True,False) for z_ in (2,2.5,3,4,6)] + [("cukup",True,lam_,z_) for lam_ in (.3,1.,2.) for z_ in (2,2.5,3,3.5,4,5,6)] + [("no ceiling",True,1.,z_) for z_ in (3,10)]
def tune_one(a):
    size, s_ = a; b_, g_, n_ = market(s_, size); F_ = precompute(b_, g_, n_, crowd)
    return [{"size": size, "seed": s_, "rule": rule, "step": step, "lam": lam_, "z": float(z_), **run_pool(b_, g_, "cukup" if rule == "no ceiling" else rule, F_, z=z_, lam=lam_, avg_short=avg_short, finish=step, cap=rule != "no ceiling", **pool_of(size))} for rule, step, lam_, z_ in SETTINGS]
dev = pd.DataFrame(pmap(tune_one, [(k, s_) for k in ("large","400","200","pilot") for s_ in DEV[k]]))
tune = table(dev, ["size","rule","step","lam","z"]).reset_index().rename(columns={YES: "yes in 2 days", SAVED: "saved per 100", "promises broken %": "broken %", POOLS: "pools broken %"})[["size","rule","step","lam","z","yes in 2 days","saved per 100","broken %","pools broken %"]]
LIMIT = 2.                                                                       # at most 2% of pools may break any promise
def best(t_):
    """The written rule: drop settings over the limit, keep those within 1 point of the fastest, most bills saved first."""
    ok_ = t_[t_["pools broken %"] <= LIMIT]; return ok_[ok_["yes in 2 days"] >= ok_["yes in 2 days"].max()-.01].sort_values("saved per 100", ascending=False)
at = lambda size, rule: tune[(tune["size"] == size) & (tune.rule == rule)]
near = best(at("pilot","cukup")); top = tuple(near.iloc[0][["lam","z"]]); w = dev[(dev["size"] == "pilot") & (dev.rule == "cukup")].pivot(index="seed", columns=["lam","z"], values=SAVED)
TIED = [k for k in zip(near.lam, near.z) if boot(w[top]-w[k])[0] <= 0]            # bills saved cannot be told apart from the first at pilot size
big = tune[(tune.rule == "cukup") & (tune["size"] != "pilot")].groupby(["lam","z"]).agg({"yes in 2 days": "mean", "saved per 100": "mean", "pools broken %": "max"}).loc[TIED].reset_index()
LAM, Z = [float(x) for x in best(big).iloc[0][["lam","z"]]]                       # so the three larger sizes decide, by the same rule
mine = {k: at(k,"cukup").set_index(["lam","z"]).loc[(LAM,Z)] for k in SIZES}
HOLDS = {k: {"pools broken %": round(float(x["pools broken %"]),2), "points behind the fastest safe setting": round(100*float(best(at(k,"cukup"))["yes in 2 days"].max()-x["yes in 2 days"]),1)} for k, x in mine.items()}
RIVALS = {(rule, size): best(at(size, rule)).iloc[0] for rule in ("full","average") for size in SIZES}      # the better version of each rule with no model: with or without the last-day step
OTHER = {(rule, size): best(at(size, rule)[at(size, rule).step != v.step]).iloc[0] for (rule, size), v in RIVALS.items()}      # and the best setting of the other version
FASTEST = {k: tuple(best(at(k,"cukup")).iloc[0][["lam","z"]]) for k in SIZES}
METRICS["pool_params"] = {"z": Z, "lambda": LAM, "cap": True, "limit_pools_broken_%": LIMIT, "tied_at_pilot_size": [list(k) for k in TIED], "chosen_setting_at_each_size": HOLDS, "one_setting_safe_at_every_size": all(x["pools broken %"] <= LIMIT for x in HOLDS.values()),
    "one_setting_good_at_both_sizes": all(x["pools broken %"] <= LIMIT and x["points behind the fastest safe setting"] <= 1 for x in HOLDS.values()), "z_average_rule": float(RIVALS["average","pilot"].z), "avg_short": round(avg_short,3),
    "best_at_each_size": {k: {"lambda": x[0], "z": x[1]} for k, x in FASTEST.items()}, "last_day_step_helps": {f"{r_}, {k}": bool(x.step) for (r_, k), x in RIVALS.items()}}; METRICS["tune"] = tune.round(4).to_dict("records")
for size, n_ in SIZES.items():
    t_ = tune[(tune["size"] == size) & (tune.rule == "cukup")]; print(f"\n{n_} bills, {len(DEV[size])} development markets. Cukup by z (across) and lambda"); print(t_.assign(**{"yes in 2 days": 100*t_["yes in 2 days"]}).pivot(index="z", columns="lam", values=["yes in 2 days","saved per 100","pools broken %"]).T.round(2).to_string())
    t_ = tune[(tune["size"] == size) & (tune.rule != "cukup")]; print(t_.assign(rule=t_.rule+np.where(t_.step, ", last-day step", ", no last-day step"), **{"yes in 2 days": 100*t_["yes in 2 days"]}).set_index(["rule","z"])[["yes in 2 days","saved per 100","pools broken %"]].T.round(2).to_string())
print("\nchosen:", json.dumps(METRICS["pool_params"], indent=1))

# %% [markdown]
# **What the tables say.** At pilot size *z* = 3 is the fastest setting that passes. *z* = 2.5 is 2 points faster, but 2.3 to 2.8% of 600 pools broke a promise, just over the limit. That is close: with more
# development pools it might have passed. We did not bend the rule, and *z* = 3 is the safer choice. *lambda* hardly matters at this size: 0.3 and 1 save the same number of bills within noise. The larger markets decide for *lambda* = 1. So the app uses **z = 3 and lambda = 1**.
#
# **One setting for every size.** It stays under the 2% limit at all four sizes: 0.7% of pools at 80 bills, and none of the 100, 60 and 20 larger markets. Up to 400 bills it is within 1 point of the fastest
# safe setting. At 1,200 bills it is 1.1 points behind, so a pool of that size should be tuned again.
#
# **The last-day step** helps the rules with no model at pilot size. Full reserve saves 0.6 more bills per 100 with it and is 0.9 points slower, which our rule counts as equal. At 1,200 bills the step costs full reserve 5 points and 1.1 saved bills. So
# the main rival has the step at pilot size and does not have it at large size.
#
# **The ceiling is our choice, not the data's.** With the same *z* and *lambda* but no ceiling, 35.4% of pilot clinics hear an early yes instead of 32.3%, and 1.0% of pools break a promise. It saves 0.6 fewer bills per 100. By the rule above it would
# win. Without the ceiling the pool can turn down a bill that is hard to forecast, even when it holds enough money to pay it in full, and keep that money for easier bills. We do not want to tell a rescuer that the money is there and the answer is still no.
# So we keep the ceiling, and we show the version without it in the tuning, pilot and large tables.

# %%
def step_name(rule, step): return {"full": "Full reserve", "average": "Average reserve"}[rule] + (", with last-day step" if step else ", no last-day step")
def rules_at(size):
    """Every rule in the tables: name, and what run_pool needs. The better version of each rule with no model comes first."""
    out = {"Crowd only, no pool": {"policy": "none"}, "Grant on day 0": {"policy": "grant"}, "Finish at the deadline": {"policy": "deadline"}}
    for rule in ("full","average"):
        for v in (RIVALS[rule,size], OTHER[rule,size]): out[step_name(rule, v.step)] = {"policy": rule, "z": v.z, "finish": bool(v.step)}
    out[OURS] = {"policy": "cukup", "z": Z, "lam": LAM}
    out["Same rule, logistic forecast"] = {**out[OURS], "F": "logit"}; out["Same rule, no ceiling"] = {**out[OURS], "cap": False}; out[OLD] = {"policy": "cukup", "z": 10., "lam": 1., "cap": False}
    if FASTEST[size] != (LAM, Z) and size == "large": out["Cukup, tuned at this size"] = {**out[OURS], "lam": FASTEST[size][0], "z": FASTEST[size][1]}
    out["Perfect foresight (speed limit)"] = {"policy": "oracle", "lam": LAM}; return out
OURS, OLD = "Cukup (used)", "First version: no ceiling, z = 10"; FULL, AVERAGE = [{k: step_name(r_, RIVALS[r_,k].step) for k in SIZES} for r_ in ("full","average")]
def play(b, g_, n_, size, rules, **more):
    F = {k: precompute(b, g_, n_, m_) for k, m_ in (("boost", crowd), ("logit", logit)) if k == "boost" or any(x.get("F") == k for x in rules.values())}
    return [{"rule": nm, **run_pool(b, g_, **{**x, "F": F[x.get("F","boost")]}, avg_short=avg_short, **pool_of(size), **more)} for nm, x in rules.items()]
cols = ["bills paid in full",YES,SAVED,"saved (crowd alone would fail)","long-wait animals saved","RM from crowd","treatment paid per pool RM","promises broken %",POOLS,"largest RM short"]
pool_tab = table(pd.DataFrame(play(te_b, G, N, "large", rules_at("large"))), "rule"); METRICS["pool"] = pool_tab.round(4).reset_index().to_dict("records"); pool_tab[cols].round(3)

# %% [markdown]
# One test window is one draw. Below, whole markets are simulated again with new bills and new gifts, while the models and the setting stay
# frozen: 200 pilot markets of 80 bills and 20 large ones of 1,200. No test market was drawn before the setting was fixed. Every gain is a paired difference on the same markets. We give its mean, the 5 to 95% range **of that mean**
# (whole markets drawn again 2,000 times), and the 5 to 95% range **of single markets**, which is what one real pool would feel.

# %%
def replicate(size, seeds, rules, **sim_kw):
    return pd.DataFrame(pmap(lambda s_: [{"seed": s_, **x} for x in play(*market(s_, size, **sim_kw), size, rules)], seeds))
def gains(d, mine, others, by="rule"):
    out = {}
    for c_, nm, k in [(YES,"yes_2d_points",100), (SAVED,"saved_per_100",1)]:
        pv = d.pivot(index="seed", columns=by, values=c_)*k
        out[nm] = {o: {"mean": round(float((pv[mine]-pv[o]).mean()),2), "range": boot(pv[mine]-pv[o]).round(2).tolist(), "single_markets": np.percentile(pv[mine]-pv[o], [5,95]).round(1).tolist()} for o in others}
    return out
def show_gains(g): return pd.DataFrame([{"against": o, "measure": {"yes_2d_points": "yes in 2 days, points", "saved_per_100": "saved per 100 bills"}[nm], "mean": x["mean"], "5-95% of the mean": x["range"], "5-95% of single markets": x["single_markets"]}
                                        for nm, d in g.items() for o, x in d.items()]).set_index(["measure","against"])
rep, means, GAIN = {}, {}, {}
for size, seeds in [("pilot", range(20000,20200)), ("large", range(30000,30020))]:
    rep[size] = replicate(size, seeds, rules_at(size)); means[size] = table(rep[size], "rule"); GAIN[size] = gains(rep[size], OURS, [k for k in rules_at(size) if k not in (OURS, "Crowd only, no pool", "Perfect foresight (speed limit)")])
METRICS["pool_pilot"], METRICS["pool_rep"] = [means[k][cols].round(4).reset_index().to_dict("records") for k in ("pilot","large")]
METRICS["pool_pilot_gain"], METRICS["pool_gain"] = GAIN["pilot"], GAIN["large"]; METRICS["main_rival"] = {k: FULL[k] for k in ("pilot","large")}
print(f"PILOT SIZE, 200 markets of 80 bills. Main rival: {FULL['pilot']}. {OURS} minus each rule:"); print(show_gains(GAIN["pilot"]).to_string()); means["pilot"][cols].round(3)

# %%
print(f"LARGE SIZE, 20 markets of 1,200 bills. Main rival: {FULL['large']}. {OURS} minus each rule:"); print(show_gains(GAIN["large"]).to_string()); means["large"][cols].round(3)

# %% [markdown]
# ### What is the risk for one pool?
# A promise is broken when the pool cannot pay the whole shortfall on the due date. We count it per promise, per pool (any broken promise during the market), and by the largest amount a promise was short.
# 200 markets are too few to measure a risk near 1%, so here we use 1,000 pilot markets (the 200 above and 800 new ones), and 300 more where giving is 40% below the forecast from the first day.

# %%
EARLIER = "Earlier setting: z = 2, lambda = 0.3"; RISKS = {OURS: rules_at("pilot")[OURS], EARLIER: {"policy": "cukup", "z": 2., "lam": .3}, AVERAGE["pilot"]: rules_at("pilot")[AVERAGE["pilot"]]}
risk = pd.concat([replicate("pilot", range(20000,21000), RISKS).assign(giving="as expected"), replicate("pilot", range(21000,21300), RISKS, demand=.6).assign(giving="40% less, from the first day")])
def sure(k, n): return [100*float(special.betaincinv(k, n-k+1, .025)) if k else 0., 100*float(special.betaincinv(k+1, n-k, .975)) if k < n else 100.]      # exact 95% interval of a share
rows = []
for (giving, rule), x in risk.groupby(["giving","rule"], sort=False):
    k = int((x["promises broken"] > 0).sum()); rows.append({"giving": giving, "rule": rule, "pools": len(x), "promises": int(x["promises made"].sum()), "broken": int(x["promises broken"].sum()), "broken, % of promises": round(100*x["promises broken"].sum()/x["promises made"].sum(),3),
        "pools with one or more, %": round(100*k/len(x),2), "95% interval": [round(v,1) for v in sure(k, len(x))], "RM short, average": round(float(x["RM short"].sum())/max(1,int(x["promises broken"].sum()))), "RM short, largest": round(float(x["largest RM short"].max())), YES: round(x[YES].mean(),4), SAVED: round(x[SAVED].mean(),2)})
risk_tab = pd.DataFrame(rows).set_index(["giving","rule"]); METRICS["pool_risk"] = rows; x = rows[0]; METRICS["pool_pilot_broken"] = {"broken": x["broken"], "made": x["promises"], "RM_short_each": x["RM short, average"], "RM_short_largest": x["RM short, largest"], "pools_%": x["pools with one or more, %"], "pools_%_95": x["95% interval"], "markets": x["pools"]}
risk_tab

# %%
# Speed against bills saved: every safe Cukup setting we tried (dots, development markets) and the rules compared (squares, test markets)
fig, ax = plt.subplots(1, 2, figsize=(10.5, 3.8), sharey=True); short = {"Finish at the deadline": "Finish at\nthe deadline", OURS: "Cukup", "Perfect foresight (speed limit)": "Perfect foresight"}
place_ = {("Finish at\nthe deadline","pilot"): (-6,-30,"left"), ("Finish at\nthe deadline","large"): (-6,-30,"left"), ("Average reserve","pilot"): (8,6,"left"), ("Full reserve","pilot"): (-8,-17,"right"), ("Cukup","large"): (-9,-4,"right")}          # where each label has room
for a, size, ttl in [(ax[0],"pilot","Pilot: 80 bills"), (ax[1],"large","Large: 1,200 bills")]:
    d_ = at(size, "cukup"); d_ = d_[d_["pools broken %"] <= LIMIT]; a.plot(100*d_["yes in 2 days"], d_["saved per 100"], ".", color=PINK, label="other safe Cukup settings")
    for k in ["Finish at the deadline", FULL[size], AVERAGE[size], OURS, "Perfect foresight (speed limit)"]:
        x, y = 100*means[size].loc[k,YES], means[size].loc[k,SAVED]; nm = short.get(k, k.split(",")[0]); dx, dy, ha = place_.get((nm,size), (9,-3,"left"))
        a.plot(x, y, "s", color=WINE if k == OURS else GREY, ms=8); a.annotate(nm, (x, y), xytext=(dx,dy), textcoords="offset points", ha=ha)
    a.set(title=ttl, xlabel="clinic has a yes within 2 days, % of bills", xlim=(0,75))
ax[0].set_ylabel("bills saved per 100"); ax[0].legend(frameon=False, loc="lower left"); plt.tight_layout(); plt.show()

# %% [markdown]
# **Reading the result.** **At pilot size** 32% of clinics hear yes within 2 days. With full reserve it is 24%. The gain is 7.9 points (5 to 95% range of the average: 7.5 to 8.4). One single pool of 80 bills could see a gain
# from 1 to 15 points. The price is 0.2 fewer bills saved per 100 than full reserve (0.1 to 0.3), and a small risk. Against full reserve without the last-day step, it is 7.1 points faster and saves 0.4 more.
#
# **The risk.** Of 1,000 pilot pools, 1.3% broke a promise (95% interval 0.7 to 2.2%). Counted per promise that is 14 of 41,111. The average broken promise was RM 36 short, the largest RM 105. When giving was 40% below the forecast from the first day,
# 4.7% of pools broke one. The earlier setting broke one in 8.7% of pools, and in 24% when giving was low. It was 3 points faster. Average reserve is a little safer than ours (0.5%) and 7 points slower.
#
# **At large size** the same setting gives 37% early yeses against 29% with full reserve, and saves 2.3 fewer bills per 100. Average reserve is the better rule with no model at this size (31%): against it the gain is 6 points, and we save 1.9 fewer per 100. Tuned for that size it would give 38% and save 1.1 fewer.
# The rule of the first version, with no ceiling and *z* = 10, is better than ours there on both counts: 39%, and 1.9 more bills saved per 100. At pilot size the same rule falls below full reserve (23%). A pool that grows must be tuned again.
#
# **The boosted model is not what makes the difference.** A logistic forecast inside the same rule does at least as well at pilot size (as fast within noise, 0.1 more bills saved per 100). At large size it is 1 point faster and saves 0.4 more. The speed comes from having a forecast at all.
# We keep boosting because the app also shows the forecast on every bill, and there it has the lower error (section 4).
#
# The pool can only spend the cash it has, so we do not expect any rule to save many more bills than the best simple one. What forecasts buy is **speed**. For a sick animal, two days against three weeks is the whole point.

# %% [markdown]
# ### Urgent animals first
# A review of the app found that a score alone can give a routine spay its yes before an animal that was hit by a car. So when a clinic confirms a bill, it can now tick **"cannot wait two weeks"**.
# Those bills go to the front of the queue. Among the urgent bills, and among the others, the order is the same score as before. Nothing else changes in this test: an urgent bill that does not fit the pool still waits,
# and a smaller bill behind it may go ahead.
#
# What does this change, and what does it cost? We play 1,000 new pilot markets twice, with the usual order and with urgent first. The bills and the gifts are the same. Before anything else is known, each surgery or illness bill
# is marked urgent with a chance of 25%. **The 25% is a guess.** No clinic has told us how often it would tick the box. Apart from the next part, "The first part, now", the other tables in this notebook use the usual order, because no bill in them is marked.

# %%
URGENT, ORDERS, US = .25, {"usual order": False, "urgent first": True}, range(24000,25000)                # seeds used nowhere else
def urgent_one(s_):
    b, g_, n_ = market(s_, "pilot"); urgent = (b.kind.values < 2) & (np.random.default_rng((s_,25)).random(len(b)) < URGENT); F = precompute(b, g_, n_, crowd)          # surgery and illness only
    return [{"order": k, "seed": s_, "bills": len(b), "RM urgent": b.total[urgent].sum(), "RM others": b.total[~urgent].sum(), **run_pool(b, g_, F=F, policy="cukup", z=Z, lam=LAM, urgent=urgent, urgent_first=f_, **pool_of("pilot"))} for k, f_ in ORDERS.items()]
U_ = pd.DataFrame(pmap(urgent_one, US)); U_["others"] = U_.bills-U_["urgent bills"]; U_["saved"] = U_[SAVED]*U_.bills/100; U_["late"] = 100*(U_["promises broken"] > 0); U_["one"] = 1
ASK = {"urgent bills with a yes in 2 days, %": ("urgent, yes in 2 days","urgent bills","urgent_yes_in_2_days_%"), "other bills with a yes in 2 days, %": ("others, yes in 2 days","others","others_yes_in_2_days_%"), "urgent bills with a yes in 14 days, %": ("urgent, yes in 14 days","urgent bills","urgent_yes_in_14_days_%"),
       "bills saved per 100": ("saved","bills","saved_per_100"), "pools that ever paid late, %": ("late","one","pools_ever_paid_late_%")}
two = {k: U_[U_.order == k].reset_index(drop=True) for k in ORDERS}; usual, first = two.values(); out = {k: {} for k in (*ORDERS,"difference")}
for nm, (a, b, key) in ASK.items():                                              # shares of all bills in all markets together; whole markets are drawn again for the range
    k100 = 1 if key.startswith("pools") else 100; x = np.column_stack([usual[a], usual[b], first[a], first[b]]).astype(float); one_ = lambda j: lambda y: k100*y[:,j].sum()/y[:,j+1].sum(); gap_ = lambda y: one_(2)(y)-one_(0)(y)
    for k, f in zip(out, (one_(0), one_(2), gap_)): out[k][nm] = {"mean": round(float(f(x)),2), "range": boot(x, f).round(2).tolist()}
RES_ = [c for c in usual.columns if c != "order"]; SAME = float((usual[RES_] == first[RES_]).all(axis=1).mean())
AVG_RM = {k: round(float(usual[f"RM {k}"].sum()/usual[n_].sum())) for k, n_ in (("urgent","urgent bills"), ("others","others"))}
METRICS["urgent_first"] = {"markets": len(US), "bills_per_market": SIZES["pilot"], "guess_share_marked_urgent": URGENT, "who_can_be_urgent": "surgery and illness bills", "urgent_bills": int(usual["urgent bills"].sum()), "other_bills": int(usual.others.sum()), "average_bill_RM": AVG_RM,
    "markets_where_the_order_changed_nothing_%": round(100*SAME,1), **{k.replace(" ","_"): {ASK[nm][2]: x for nm, x in v.items()} for k, v in out.items()}}
print(f"{len(US):,} markets, {METRICS['urgent_first']['urgent_bills']:,} urgent bills (average RM {AVG_RM['urgent']}) and {METRICS['urgent_first']['other_bills']:,} others (average RM {AVG_RM['others']}). In {SAME:.0%} of markets both orders end the same.")
pd.DataFrame({(k, c): {nm: x[c] for nm, x in v.items()} for k, v in out.items() for c in ("mean","range")}).rename(columns={"range": "5-95% range"})

# %% [markdown]
# **It helps urgent animals only a little, and other bills wait longer for it.** With urgent first, 21.2% of urgent bills have a yes within 2 days, against 20.6% with the usual order. That is 0.6 points more (range 0.5 to 0.8). Within 14 days it is 44.7% against 43.5%.
# The other bills lose 0.4 points within 2 days. There are many more of them: 76 more urgent bills had a yes within 2 days, and 292 fewer others. The number of bills saved does not change. Of 1,000 pools, 4 ever paid late with urgent first and 7 with the usual order. Three pools are too few to call it safer. In 66% of the markets the order changed nothing.
#
# **Why so little.** The order only matters on a morning when the pool has room for one bill and not for the next. When an urgent bill is first in line and still gets no yes, it is waiting for money, not for its turn. Urgent bills are also larger: RM 677 on average, against RM 493 for the others.
# So this fixes a wrong order. It does not make a small pool able to promise a large operation, and a small spay can still get its yes first. **More than half of the urgent bills still have no yes after two weeks.** To pay these bills, the pool needs more money. The next part, "The first part, now", tests a much smaller promise.
# We keep the rule, because a bill that cannot wait should not stand behind one that can, and each of the others loses very little by it.
#
# **What we do not know.** The 25% is a guess. If a clinic marks every bill, the order among its bills is the usual one again and it jumps ahead of honest clinics. A pilot must count how often each clinic marks a bill as "cannot wait".

# %% [markdown]
# ### The first part, now
# **In short.** If the pool cannot promise the whole bill of an animal that cannot wait, it promises the first RM 100. Within 2 days, 96 of 100 such bills then have a safe first RM 100, instead of 58. The price: 0.28 fewer bills are saved per 100, and the other animals carry all of that loss. The rest of this part shows how we tested this.
#
# Urgent bills are large. A pool that cannot promise RM 677 can often still promise RM 100. So when an urgent bill does not fit, the pool now promises its **first part**, a small fixed amount. At the prices we guess in section 6, RM 100 pays an examination and most of the medicine.
# **No clinic has confirmed this, or told us that it would start with RM 100.**
# - Every morning the whole bill is tried first, without its own part in the ladder. For a part, the pool keeps money ready in the same way as for a whole bill.
# - Gifts to the bill pay the first part first. On the due date the pool pays what is still missing of it. **So it is a promise, not money today.** If the pool cannot pay the part in full that day, it counts as paying late. If the rest never comes, the bill still counts as not saved.
# - **If a bill is not full on its due date,** it stays open for 14 more days. Then its gifts pay the clinic for the work it has finished, and at least the first RM 100 if the animal could not wait. The rest joins the pool. The first RM 100 must stay with the clinic: in 46 of 100 part promises the bill is not full on its due date, and its first RM 100 is made only of gifts.
#
# **Our simulation does not do this last step.** It closes a bill on its due date, and all its gifts stay with the clinic. That is a big difference: the gifts left on bills that never fill are several times more money than the pool itself gets (both sums are printed under the table). We do not know how much of it would pay for finished work and how much would join the pool. So our tables show the pool without this money.
#
# **What we look for, written before the run.** We compare with today's rule, which has no part promises. There are two limits: at most 2% of pools ever pay late, and at most 0.2 fewer bills are saved per 100. Among the settings inside both limits, we take the one that gives the most urgent bills a safe first part within 2 days. "Safe" means that the whole bill or its first part is promised, or that gifts cover the first part.
# We choose the size, and whether a part is tried at once or after all whole bills, on 1,000 development markets that are used nowhere else. As above, 25% of surgery and illness bills are marked, a guess.

# %%
FIRST_SIZES, TRIED, LOST, LARGER = (100,150,200,250,300), ("at once","after the whole bills"), .2, 200
SEEDS_1 = {"development": range(70000,71000), "test": range(80000,82000), "test, giving 40% below the forecast": range(84000,86000), "test, more bills marked urgent": range(87000,88000)}      # used nowhere else
def every_ringgit(b, g_, goal):
    """The same table as precompute(), without a forecast: strangers bring nothing more, so the pool keeps exactly what is missing of the first part (divided by the shock margin here, because the ladder adds it again)."""
    F = np.zeros((3, len(b), H)); F[0] = np.maximum(0, goal[:,None]-np.cumsum(np.column_stack([np.zeros(len(b)), g_[b.index]]), 1)[:,:H])/1.15; return F
def first_one(a):
    """One market, played once for each row of `plays`: a name, how many times the usual pool money, the size of the first part, when it is tried (None: today's rule, we only count when the first part was safe), and
    optionally True for the rule without a forecast."""
    s_, demand, share, plays = a; b, g_, n_ = market(s_, "pilot", demand=demand); urgent = (b.kind.values < 2) & (np.random.default_rng((s_,25)).random(len(b)) < share); F = precompute(b, g_, n_, crowd)      # marked as above
    goal = {x[2]: np.where(urgent, np.minimum(x[2], b.total.values), 0.) for x in plays}; F1 = {rm: precompute(b, g_, n_, crowd, y) for rm, y in goal.items()}      # the same crowd model, asked for the first part
    return [{"case": k, "seed": s_, "bills": len(b), "one": 1, **run_pool(b, g_, F=F, policy="cukup", z=Z, lam=LAM, urgent=urgent, part={"rm": rm, "F": every_ringgit(b, g_, goal[rm]) if plain else F1[rm], "tried": w, "count_more": True}, **{x: times*y for x, y in pool_of("pilot").items()})} for k, times, rm, w, *plain in plays]
def play_first(which, plays, demand=1., share=URGENT):
    d = pd.DataFrame(pmap(first_one, [(s_, demand, share, plays) for s_ in SEEDS_1[which]])); d["others"] = d.bills-d["urgent bills"]; d["saved"] = d[SAVED]*d.bills/100; d["late"] = d["promises broken"] > 0; return {k: x.reset_index(drop=True) for k, x in d.groupby("case", sort=False)}
def per100(x, a, b): return 100*float(x[a].sum()/x[b].sum())
dev1 = play_first("development", [((rm, w), 1, rm, w) for rm in FIRST_SIZES for w in (None, *TRIED)]); rows = []
for (rm, w), x in dev1.items():
    if w: rows.append({"first part, RM": rm, "tried": w, "safe in 2 days, % of urgent bills": per100(x, "first part safe in 2 days", "urgent bills"), "the same with today's rule, %": per100(dev1[rm,None], "first part safe in 2 days", "urgent bills"),
                       "bills saved per 100, less than today": per100(dev1[rm,None], "saved", "bills")-per100(x, "saved", "bills"), "pools that ever paid late, %": per100(x, "late", "one")})
tune1 = pd.DataFrame(rows); fair = tune1[tune1["pools that ever paid late, %"] <= LIMIT]; lost_ = fair["bills saved per 100, less than today"]; PASSED = fair[lost_ <= LOST]
near1 = PASSED if len(PASSED) else fair[lost_ <= lost_.min()+.05]                       # if no setting passes: the ones that lose the fewest saved bills, equal within 0.05
top1 = near1.sort_values("safe in 2 days, % of urgent bills", ascending=False).iloc[0]; FIRST_RM, FIRST_TRIED = int(top1["first part, RM"]), top1.tried
print(f"{len(SEEDS_1['development']):,} development markets. Settings that pass both limits: {len(PASSED)} of {len(tune1)}. Used: RM {FIRST_RM}, tried {FIRST_TRIED}."); tune1.round(2).set_index(["first part, RM","tried"])

# %% [markdown]
# **No setting passes both limits.** Every size costs more than 0.2 saved bills per 100, because money for a bill that is never finished cannot finish another bill. **We had not planned what to do in this case.** After we had seen this table, we made a new rule: take the settings that lose the fewest saved bills (within 0.05 counts as equal),
# and among them the one with the most safe first parts. That gives **RM 100, tried at once**. It loses 0.26 saved bills per 100, so it misses our own limit. We use it anyway, because 39 more of 100 urgent bills then have a safe first part within 2 days. The charity that runs the pool may decide differently.
#
# A small part is always easier to promise, and RM 100 pays for little. So we also test RM 200, which would pay the fluids too. All columns below use the same 2,000 new markets. The last column is a simple rule **without a forecast**: the pool keeps every missing ringgit of the first part.

# %%
NOW, NEW, PLAIN, BIG, BIG_NEW, NOW_L, NEW_L = "today's rule", f"first part, RM {FIRST_RM}", f"first part, RM {FIRST_RM}, no forecast", "today's rule, pool twice as large", f"first part, RM {FIRST_RM}, pool twice as large", f"today's rule, counted for RM {LARGER}", f"first part, RM {LARGER}"
two1 = [(NOW,1,FIRST_RM,None), (NEW,1,FIRST_RM,FIRST_TRIED)]
fresh = play_first("test", two1 + [(PLAIN,1,FIRST_RM,FIRST_TRIED,True), (BIG,2,FIRST_RM,None), (BIG_NEW,2,FIRST_RM,FIRST_TRIED), (NOW_L,1,LARGER,None), (NEW_L,1,LARGER,FIRST_TRIED)]); low1 = play_first("test, giving 40% below the forecast", two1, .6)
ASK1 = {"urgent bills: yes for the whole bill in 2 days, %": ("urgent, yes in 2 days","urgent bills","urgent_whole_yes_in_2_days_%"), "urgent bills: first part safe in 2 days, %": ("first part safe in 2 days","urgent bills","urgent_first_part_safe_in_2_days_%"),
        "urgent bills: first part safe in 14 days, %": ("first part safe in 14 days","urgent bills","urgent_first_part_safe_in_14_days_%"), "urgent bills: yes for the whole bill in 14 days, %": ("urgent, yes in 14 days","urgent bills","urgent_whole_yes_in_14_days_%"),
        "other bills: yes in 2 days, %": ("others, yes in 2 days","others","others_yes_in_2_days_%"), "other bills: yes in 14 days, %": ("others, yes in 14 days","others","others_yes_in_14_days_%"), "bills saved per 100": ("saved","bills","saved_per_100"),
        "urgent bills saved, per 100 urgent bills": ("urgent bills saved","urgent bills","urgent_saved_per_100_urgent_bills"), "other bills saved, per 100 other bills": ("other bills saved","others","others_saved_per_100_other_bills"),
        "pools that ever paid late, %": ("late","one","pools_ever_paid_late_%"), "RM of pool money per 100 bills, for first parts of bills never finished": ("RM from pool to parts","bills","RM_to_parts_of_unfinished_bills_per_100_bills")}
def ranged(x, a, b, base=None, k=100, d=2):
    """k times a/b over all markets together, or its difference from the same share in `base`, with a 5 to 95% range (whole markets drawn again)."""
    y = np.column_stack([x[a], x[b]] + ([] if base is None else [base[a], base[b]])).astype(float); f = lambda y: k*(y[:,0].sum()/y[:,1].sum() - (y[:,2].sum()/y[:,3].sum() if base is not None else 0)); return {"mean": round(float(f(y)),d), "range": boot(y, f).round(d).tolist()}
def told(x, base=None): return {key: ranged(x, a, b, base) for a, b, key in ASK1.values()}
def ever_late(x): k = int(x.late.sum()); return {"pools": k, "of": len(x), "share_%": round(100*k/len(x),2), "95%_interval": [round(v,1) for v in sure(k, len(x))]}
def parts_of(x):
    k = int(x["parts promised"].sum()); full = int(x["parts, bill paid in full"].sum()); return {"part_promises": k, "per_100_urgent_bills": round(per100(x, "parts promised", "urgent bills"),1), "average_RM_kept_ready_on_the_day_of_the_promise": ranged(x, "RM kept ready for parts", "parts promised", k=1, d=1),
        "whole_bill_promised_later_%": round(per100(x, "parts, whole bill promised later", "parts promised"),1), "bill_paid_in_full_in_the_end_%": round(100*full/k,1), "bill_never_finished_%": round(100-100*full/k,1), "pool_paid_something_on_the_due_date_%": round(per100(x, "parts, pool paid it", "parts promised"),1), "average_RM_paid_then": round(float(x["RM from pool to parts"].sum()/x["parts, pool paid it"].sum())), "parts_not_paid_in_full_on_the_day": int(x["parts broken"].sum()),
        "average_days_from_the_promise_to_the_due_date": ranged(x, "parts, days until the due date", "parts promised", k=1, d=1), "never_finished_and_first_part_only_from_gifts_%": ranged(x, "parts, never finished, first part all from gifts", "parts promised", d=1),
        **{f"chance_that_strangers_finish_the_bill_under_{q}%_at_the_promise_%": ranged(x, f"parts, chance that strangers finish the bill under {q}%", "parts promised", d=1) for q in (1,10)}}
def groups(x, y): return {who: {"today": int(x[k].sum()), "with_the_first_part": int(y[k].sum()), "difference": int((y[k]-x[k]).sum()), "range": boot((y[k]-x[k]).values, lambda v: v.sum()).round().astype(int).tolist()} for who, k in (("urgent","urgent bills saved"), ("others","other bills saved"))}      # counted in all markets together
def pair(d, a, b): return {"today": told(d[a]), "with_the_first_part": told(d[b]), "difference": told(d[b], d[a]), "pools_that_ever_paid_late": {"today": ever_late(d[a]), "with_the_first_part": ever_late(d[b])}, "saved_bills": groups(d[a], d[b]), "parts": parts_of(d[b])}
def of_100(d, a, b):                                                                 # the same result, counted in every 100 bills posted
    f = lambda x, k: per100(x, k, "bills"); return {"urgent_bills": round(f(d[a], "urgent bills"),1), "more_urgent_bills_with_a_safe_first_part_in_2_days": round(f(d[b], "first part safe in 2 days")-f(d[a], "first part safe in 2 days"),1), "fewer_other_bills_with_a_yes_in_2_days": round(f(d[a], "others, yes in 2 days")-f(d[b], "others, yes in 2 days"),2), "fewer_bills_saved": round(f(d[a], "saved")-f(d[b], "saved"),2)}
METRICS["first_part"] = {"first_part_RM": FIRST_RM, "tried": FIRST_TRIED, "markets": len(fresh[NOW]), "bills_per_market": SIZES["pilot"], "urgent_bills": int(fresh[NOW]["urgent bills"].sum()), "guess_share_marked_urgent": URGENT, "seeds": {k: f"{v[0]} to {v[-1]}" for k, v in SEEDS_1.items()},
    "choice": {"limit_pools_late_%": LIMIT, "limit_fewer_saved_per_100": LOST, "settings_that_pass": len(PASSED), "table": tune1.round(2).to_dict("records")}, **pair(fresh, NOW, NEW), "of_every_100_bills": of_100(fresh, NOW, NEW),
    "no_forecast_keeps_every_ringgit": {**pair(fresh, NOW, PLAIN), "against_the_rule_with_the_forecast": told(fresh[PLAIN], fresh[NEW])},
    "pool_twice_as_large": {**pair(fresh, BIG, BIG_NEW), "today_against_the_usual_pool": told(fresh[BIG], fresh[NOW])}, "giving_40%_below_the_forecast": {"markets": len(low1[NOW]), **pair(low1, NOW, NEW)}, f"first_part_of_RM{LARGER}": pair(fresh, NOW_L, NEW_L)}
F_ = METRICS["first_part"]; F_["RM_a_market"] = {"gifts_left_on_bills_never_full": round(float(fresh[NEW]["RM of gifts left on bills never full"].mean())), "came_into_the_pool": round(float(fresh[NEW]["RM that came into the pool"].mean()))}; print(f"{F_['markets']:,} new markets, {F_['urgent_bills']:,} urgent bills. Pools that ever paid late:", json.dumps(F_["pools_that_ever_paid_late"])); print("Saved bills, all markets together:", json.dumps(F_["saved_bills"])); x = F_["parts"]; under = [x[f"chance_that_strangers_finish_the_bill_under_{q}%_at_the_promise_%"]["mean"] for q in (1,10)]
print(f"{x['part_promises']:,} part promises. The due date is {x['average_days_from_the_promise_to_the_due_date']['mean']} days later on average. Never finished: {x['bill_never_finished_%']}%. Never finished, and the first part only from gifts: {x['never_finished_and_first_part_only_from_gifts_%']['mean']}%. Not paid in full on the day: {x['parts_not_paid_in_full_on_the_day']}.")
print(f"The pool kept RM {x['average_RM_kept_ready_on_the_day_of_the_promise']['mean']} ready for a part, and RM {F_['no_forecast_keeps_every_ringgit']['parts']['average_RM_kept_ready_on_the_day_of_the_promise']['mean']} without a forecast. It paid something for {x['pool_paid_something_on_the_due_date_%']}% of the parts. Chance that strangers finish the bill, on the day of the part promise: under 1% for {under[0]}% of them, under 10% for {under[1]}%.")
print(f"Gifts left on bills that were never full, without the first RM {FIRST_RM} of urgent bills: RM {F_['RM_a_market']['gifts_left_on_bills_never_full']:,} a market. The pool itself got RM {F_['RM_a_market']['came_into_the_pool']:,}.")
pd.DataFrame({nm: {NOW: F_["today"][k]["mean"], NEW: F_["with_the_first_part"][k]["mean"], "difference": F_["difference"][k]["mean"], "its 5-95% range": F_["difference"][k]["range"], "no forecast: keep every ringgit": F_["no_forecast_keeps_every_ringgit"]["with_the_first_part"][k]["mean"]} for nm, (*_, k) in ASK1.items()}).T

# %% [markdown]
# **Almost every urgent bill quickly has a safe first part:** 96.0% within 2 days (range 95.8 to 96.2), against 58.1% with today's rule. The money itself comes on the due date, on average 20 days after the promise. And this does not pay the large bills: within 14 days 45.1% of urgent bills have a yes for the whole bill, against 44.9%.
#
# **The other animals carry the whole loss.** In these markets 493 fewer of their bills are saved (range 434 to 553), and 44 more urgent bills (9 to 78). Together that is 0.28 fewer saved bills per 100 (0.25 to 0.31). **The gain for urgent bills is small and not certain.** In 1,000 other markets it was 10 more (from 14 fewer to 35 more), and with giving 40% low it was 42 fewer (from 85 fewer to 5 more). Of 100 other bills, 0.4 fewer have a yes within 2 days.
#
# **We see no clear change in the risk.** 20 of 2,000 pools ever paid late, with and without the first part. The range of the difference is 0.35 points to both sides, so a small change is possible. Every first part was paid in full on its day here. It will not always be so: see "giving 40% below the forecast".
#
# **54 of 100 bills with a part promise are never paid in full.** We do not know what the clinic does then. It may stop, choose a cheaper treatment, ask the rescuer to pay, or end the animal's life (euthanasia). Our own model often sees this coming. For 8 of 100 part promises, the model sees a chance under 1% that strangers finish the bill.
# For 25 of 100 the chance is under 10%. The 8 are part of the 25. The pool promises the part anyway. A vet must decide whether that is right, before anybody uses this rule.
#
# **The forecast helps, but not a lot.** Without it the first part is safe within 2 days for 93.5% instead of 96.0%, and 1.0 instead of 0.4 of 100 other bills lose their early yes. But the simple rule saves slightly more bills (0.05 per 100).
#
# **Clinics have a reason to mark more bills:** a marked bill goes first. So we mark 25%, 50% and 100% of the surgery and illness bills in the same 1,000 new markets.

# %%
MARKED = (.25,.50,1.); more1 = {q: play_first("test, more bills marked urgent", two1, share=q) for q in MARKED}
def beside(d, a, b): return {nm: {"today": told(d[a])[x[2]]["mean"], "first part": told(d[b])[x[2]]["mean"], "difference, 5-95%": told(d[b], d[a])[x[2]]["range"]} for nm, x in ASK1.items()}
F_["if_clinics_mark_more_bills"] = {"markets": len(more1[1.][NOW]), "who_can_be_urgent": "surgery and illness bills", **{f"{100*q:.0f}%": {"urgent_per_100_bills": round(per100(x[NOW], "urgent bills", "bills"),1), **{k: v for k, v in pair(x, NOW, NEW).items() if k != "parts"}} for q, x in more1.items()}}
pd.DataFrame({(f"{q:.0%} marked: {per100(x[NOW], 'urgent bills', 'bills'):.0f} urgent bills in 100", c): {nm: beside(x, NOW, NEW)[nm][c] for nm in ("urgent bills: first part safe in 2 days, %", "bills saved per 100", "other bills: yes in 2 days, %")} for q, x in more1.items() for c in ("today","first part","difference, 5-95%")})

# %% [markdown]
# **More marked bills cost more.** With 25%, 50% and 100% marked, the pool saves 0.20, 0.44 and 1.07 fewer bills per 100, and 0.4, 0.7 and 2.3 of 100 other bills lose their early yes. With 100% the marked animals lose too: 0.6 fewer of 100 are saved (this number is in metrics.json, not in the table).
# So a pilot must count how often each clinic marks a bill as "cannot wait". (For 25% the larger test above gave 0.28. Other markets give a slightly different number.)

# %%
CASES_1 = {f"RM {LARGER} instead of RM {FIRST_RM}": (fresh, NOW_L, NEW_L), "a pool twice as large": (fresh, BIG, BIG_NEW), "giving 40% below the forecast": (low1, NOW, NEW)}
for k, x in CASES_1.items():
    y = pair(*x); l_, g_ = y["pools_that_ever_paid_late"], y["saved_bills"]; print(f"{k}: {l_['today']['pools']} of {l_['today']['of']:,} pools ever paid late today, {l_['with_the_first_part']['pools']} with the first part. Saved bills: {g_['urgent']['difference']:+,} urgent, {g_['others']['difference']:+,} others. Of {y['parts']['part_promises']:,} part promises, {y['parts']['bill_never_finished_%']}% were for bills never finished, and {y['parts']['parts_not_paid_in_full_on_the_day']} were not paid in full on the day.")
pd.DataFrame({(k, c): {nm: v[c] for nm, v in beside(*x).items()} for k, x in CASES_1.items() for c in ("today","first part","difference, 5-95%")})

# %% [markdown]
# **If giving is 40% below the forecast,** the first part is safe within 2 days for 89% of urgent bills, against 39% with today's rule. It costs 0.8 saved bills per 100. Of 100 other bills, 0.9 fewer have a yes within 2 days, and 1.0 fewer within 14 days. Urgent bills also get slightly fewer promises for the whole bill: 0.3 fewer of 100 within 14 days (0.1 to 0.5).
# About 4% of pools ever pay late with both rules, above our 2% limit. 9 of 20,036 first parts were not paid in full on their day.
#
# **RM 200** is safe within 2 days for 79% of urgent bills, against 37% with today's rule. But it costs 1.0 saved bills per 100, and 1.5 of 100 other bills lose their early yes. The charity must decide if that is worth it, together with a vet.
#
# **Only more money pays large bills.** With today's rule and twice the money, 30.8% of urgent bills have a yes for the whole bill within 2 days instead of 21.3%.
#
# **What we do not know.** The amounts, the prices and the share of marked bills are guesses. We assume that people give the same to a bill after a part promise. They may give less. We did not test this rule together with the deposit in "What the clinic signs".

# %% [markdown]
# ### Does the suggested gift help more than a simple rule?
# On pilot markets every rule places the same money: two extra gifts of RM 20 a day. That is four times the pool's own income, so read the differences between rules, not the level. After each gift the crowd model forecasts again and the pool looks again. If a bill needs less than
# RM 20, the rest goes to the pool.
# - **Random open bill**, **emptiest bill**, **bill nearest to full** (the simple rule; any bill not yet paid in full, promised or not), and the same among bills still waiting for a promise.
# - **Ours:** the bill with the smallest suggested gift of RM 20 or less, and the bill nearest to full when none exists. A suggestion is a gift that frees another clinic, as in the app.
# - **Straight into the pool:** no bill chosen at all. A reference, not a rival, because people want to help one animal.
#
# **Stop rule, fixed before running:** if ours beats "nearest to full" by less than 1 point of clinics with a yes in 2 days, or the 5 to 95% range of that gain includes zero,
# the app drops the suggestion and uses the simple rule.

# %%
places = {None: "No extra gifts", "random": "Random open bill", "emptiest": "Emptiest bill", "nearest": "Nearest to full (simple rule)", "waiting": "Nearest to full, still waiting",
          "cukup": "Ours: smallest gift that frees a clinic", "pool": "Straight into the pool (reference)"}
USED = dict(policy="cukup", z=Z, lam=LAM, **pool_of("pilot"))
def place_one(s_):
    b, g_, n_ = market(s_, "pilot"); out, states = [], []
    for k, nm in places.items(): out.append({"place": nm, "seed": s_, **run_pool(b, g_, place=k, gifts=(20,20) if k else (), seed=s_, log=states if k is None else None, live=(crowd, n_), **USED)})
    return [(out, [(s_, *x) for x in states])]
def amount_one(s_):                                                              # the same question with other amounts, to see how far the answer travels
    b, g_, n_ = market(s_, "pilot"); return [{"gifts": nm, "place": places[k], "seed": s_, **run_pool(b, g_, place=k, gifts=a, live=(crowd, n_), **USED)} for nm, a in (("two of RM 10",(10,10)), ("one of RM 50",(50,))) for k in ("nearest","cukup")]
GIFT_SEEDS = range(22000,22100); parts = pmap(place_one, GIFT_SEEDS); G_ = pd.DataFrame([x for out, _ in parts for x in out]); place_tab = table(G_, "place")[[YES,SAVED,"promises broken %",POOLS]]
x = G_[G_.place == places["cukup"]]; FOLLOWED = float(x["gifts that followed a suggestion"].sum()/x["gifts placed"].sum())
METRICS["gift_test"] = {"gifts": "two of RM 20 a day", "markets": len(GIFT_SEEDS), "definition": "a gift that frees another clinic", "share_of_gifts_that_followed_a_suggestion": round(FOLLOWED,4), "table": place_tab.round(4).reset_index().to_dict("records"),
                        "gain": gains(G_, places["cukup"], [places[k] for k in ("nearest","waiting","random","emptiest","pool")], "place")}
won = METRICS["gift_test"]["gain"]["yes_2d_points"][places["nearest"]]; GIFT_RULE = bool(won["mean"] >= 1 and won["range"][0] > 0); METRICS["gift_rule"] = GIFT_RULE
print(show_gains(METRICS["gift_test"]["gain"]).to_string()); print(f"\nGifts that followed a suggestion: {FOLLOWED:.1%}. The rest went to the bill nearest to full.")
print(f"Stop rule: gain over the simple rule {won['mean']} points, range {won['range']}. " + ("PASSED: the app keeps the suggestion." if GIFT_RULE else "FAILED: the app uses the simple rule."))
A_ = pd.DataFrame(pmap(amount_one, range(22200,22250))); METRICS["gift_test"]["other_amounts"] = {nm: gains(d, places["cukup"], [places["nearest"]], "place")["yes_2d_points"][places["nearest"]] for nm, d in A_.groupby("gifts")}
print("\nOther amounts, 50 more markets, gain over the simple rule in points (not part of the stop rule):", json.dumps(METRICS["gift_test"]["other_amounts"])); place_tab.round(3)

# %% [markdown]
# **The suggestion passes the stop rule, by a small margin:** 1.7 points more early yeses than the simple rule (range 1.1 to 2.3). The number of bills saved does not change (the range includes zero). In a single market it can also lose.
# Only **6% of the gifts** in "ours" followed a suggestion. On most mornings there is none of RM 20 or less, and the gift goes to the bill nearest to full. So this gain comes from a few gifts.
# With other amounts the gain is 0.65 points (two gifts of RM 10) and 3.8 points (one of RM 50).
#
# The table also says two things against a gift on a bill. Money **straight into the pool** does far more than any gift on a bill (59% against 47%), because a gift on a bill often pays what strangers would have paid
# anyway. And giving to the waiting bill nearest to full saves more bills than ours (30 against 28 per 100), though it brings hardly any early yes.
#
# **How often is there such a gift?** On every morning of the same 100 pilot markets, after the pool has made its promises, we ask for the suggested gift on every bill not yet paid in full.

# %%
st_ = [(s_, pr, a) for _, states in parts for s_, pr, a in states]; amount = np.concatenate([a for *_, a in st_]); on_promised = np.concatenate([p for _, p, _ in st_]); best_ = np.array([a.min() for *_, a in st_]); wait = np.array([(~p).any() for _, p, _ in st_])
seed_of = np.concatenate([np.full(len(a), s_) for s_, _, a in st_]); seed_m = np.array([s_ for s_, *_ in st_])
def often(lim): return {"share_of_open_bills": round(float((amount <= lim).mean()),4), "range": boot(np.array([((amount <= lim)[seed_of == s_].sum(), (seed_of == s_).sum()) for s_ in GIFT_SEEDS]), lambda x: x[:,0].sum()/x[:,1].sum()).round(4).tolist(),
    "share_of_promised_bills": round(float((amount <= lim)[on_promised].mean()),4), "mornings_with_such_a_gift": round(float((best_ <= lim).mean()),4), "of_mornings_with_a_bill_waiting": round(float((best_ <= lim)[wait].mean()),4)}
METRICS["gift_often"] = {"states": len(st_), "open_bills": len(amount), "mornings_with_a_bill_waiting": round(float(wait.mean()),4), **often(50), "share_of_waiting_bills": 0., "RM20_or_less": often(20), "RM50_or_less": often(50),
    "smallest_on_offer_that_morning": {f"RM{int(k)}": round(float((best_ == k).mean()),4) for k in GIFTS}}
print(f"{len(st_):,} mornings, {len(amount):,} open bills"); pd.DataFrame({f"RM {k} or less": often(k) for k in (20,50)})

# %% [markdown]
# **Not often.** On a given morning 2.5% of open bills have a suggested gift of RM 20 or less, and 5.2% have one of RM 50 or less. On 12% of mornings at least one bill has one of RM 20 or less, and on 26% one of RM 50 or less. So the app may
# say it only when the ladder says it, and must never imply that every small gift frees a clinic.
#
# ### Stress tests: when does this break?
# (a) Giving is 20% or 40% lower than the model expects, from the first day. (b) Giving is normal and then falls by 40% on day 60, and the model does not know. (c) People give less once a bill is guaranteed; here the model forecasts each day from what has really
# arrived. (d) Long-wait animals get no extra weight. (e) The last-day step is switched off. All with the setting the app uses, at both sizes.

# %%
CASES = [("Normal", (1,None), {}), ("Giving 20% below forecast, from the first day", (.8,None), {}), ("Giving 40% below forecast, from the first day", (.6,None), {}), ("Giving falls by 40% on day 60", (1,(60,.6)), {}), ("Guarantee cuts later gifts by 15%", (1,None), {"crowd_after": .85}),
         ("Guarantee cuts later gifts by 30%", (1,None), {"crowd_after": .7}), ("No extra weight for long waits", (1,None), {"long_w": 0.}), ("No last-day step", (1,None), {"finish": False})]
EXTRA = [.04,.08,.12]; FRESH = {"pilot": range(23000,23100), "large": range(30100,30110)}; METRICS["break_even"] = {}
def stress_one(a):
    size, s_ = a; out = []
    for world in dict.fromkeys(w_ for _, w_, _ in CASES):
        b, g_, n_ = market(s_, size, demand=world[0], drop=world[1]); F = precompute(b, g_, n_, crowd); wait = run_pool(b, g_, "deadline", **pool_of(size))
        for label, w_, kw in CASES + [(x, (1,None), {"crowd_after": .85, "extra": x}) for x in EXTRA]:
            if w_ == world: out.append({"size": size, "seed": s_, "case": label, "deadline": wait["saved (crowd alone would fail)"], "deadline per 100": wait[SAVED],
                                         **run_pool(b, g_, "cukup", F, z=Z, lam=LAM, live=(crowd, n_) if "crowd_after" in kw else None, **pool_of(size), **kw)})
    return out
S_ = pd.DataFrame(pmap(stress_one, [(k, s_) for k in FRESH for s_ in FRESH[k]])); stress = {}
for size in FRESH:
    m = table(S_[S_["size"] == size], "case").loc[[c[0] for c in CASES]]
    stress[size] = m[["saved (crowd alone would fail)",SAVED,"long-wait animals saved",YES,"promises broken %",POOLS,"largest RM short","deadline","deadline per 100"]].rename(columns={"deadline": "saved: deadline rule", "deadline per 100": "saved per 100: deadline rule"}).round(3)
METRICS["stress"], METRICS["stress_pilot"] = [stress[k].reset_index().to_dict("records") for k in ("large","pilot")]
print(f"PILOT SIZE, {len(FRESH['pilot'])} markets"); print(stress["pilot"].T.to_string()); print(f"\nLARGE SIZE, {len(FRESH['large'])} markets"); stress["large"].T

# %% [markdown]
# **Reading the stress tests.** When giving is 40% below the forecast, or falls by that much on day 60, 3 of 100 pilot pools break a promise (a smaller sample than the 300 pools above, where it was 4.7%). Early yeses drop from 32% to about 20% and 26%. The pool slows down before it breaks, because the model sees
# fewer gifts arrive. With 10 large markets one broken pool is already 10%, so read that table for direction only.
#
# **Break-even for coming back.** The real danger is row (c): a guarantee makes people give less to that bill. If it takes away 15% of later gifts, Cukup saves fewer bills than simply waiting for the deadline.
# How much **extra** giving would bring it back level? Extra giving means people who come back or bring a friend, counted as a share of normal gifts and spread over all bills. The deadline rule gets no cut and no extra.
# The answer is about 3% at pilot size and 8% at large size. Whether the product really brings that much is the first thing to measure in a live trial.

# %%
for size in FRESH:
    w = S_[S_["size"] == size].pivot(index="seed", columns="case", values=SAVED); base = S_[(S_["size"] == size) & (S_.case == "Normal")].set_index("seed")["deadline per 100"].loc[w.index]
    X_ = np.column_stack([w["Guarantee cuts later gifts by 15%"]] + [w[x] for x in EXTRA] + [base])
    level = lambda x: 100*float(np.interp(x[:,-1].mean(), np.maximum.accumulate(x[:,:-1].mean(0)), [0.]+EXTRA))          # straight line between the amounts we tried
    METRICS["break_even"][size] = {"extra_giving_%": round(level(X_),1), "range": boot(X_, level).round(1).tolist(), "saved_per_100_deadline": round(float(X_[:,-1].mean()),2),
                                   "saved_per_100_by_extra": {f"{100*x:.0f}%": round(float(a),2) for x, a in zip([0.]+EXTRA, X_[:,:-1].mean(0))}}
print(json.dumps(METRICS["break_even"], indent=1))

# %% [markdown]
# ### What the clinic signs
# A clinic will only sign if the terms are clear. These are the terms a pilot would offer. No clinic has seen or signed them, and **the app does not pay a deposit today**.
# - **On the day of the yes** the clinic gets 30% of the confirmed bill. **On the due date** it gets the rest, up to the confirmed amount.
# - **Anything above the confirmed amount** needs a new confirmation. The pool does not pay it. The rescuer does, or the clinic if the rescuer cannot.
# - **If the animal dies**, gifts to its bill stop. The pool still pays the confirmed amount, on the due date, for the work done. We count the full amount even if the work has not started. That is the harder case for the pool.
# - Gifts and pool money sit in one separate account, but a gift belongs to its bill. The deposit first uses the gifts already given to that bill. The pool lends the rest. Later gifts to that bill first pay the pool back.
#   What they have not paid back on the due date, the pool pays. That is not extra money: it is part of the shortfall the pool had promised to pay anyway. But it leaves the pool earlier.
#
# We play 4,000 new pilot markets with two rules: ours, and full reserve, which holds every ringgit of the gap. Bills and gifts are the same in every row. A pool counts as late if it ever could not pay a deposit in full on the day of the yes, or the full amount on a due date.
# - **(a)** No deposit, as today.
# - **(b)** 30% deposit, and the promise rule does not change. It does not know about deposits, so it counts money on loan as if it were still in the pool.
# - **(c)** 30% deposit, and the rule counts the loan. The change in one sentence: **a deposit the pool has lent counts as money gone from the day of the yes until that bill's due date, less what gifts to that bill have already paid back.**
#   (We first tried to count it on the day of the yes only. On 200 other markets, not shown here, 3% of our pools then paid late on a due date. Our limit is 2%.)
# - **(d)** Like (c), and 3% of the promised animals die on a random day between the yes and the due date. **The 3% is a guess.** The last row shows the same deaths without a deposit, as the app works today.
#   (An earlier version of the app paid the whole rest on the day the animal died. Played that way, about 7% of our pools paid late, in a separate test that is not shown here. So the app now waits for the due date.)
# - **(e)** Like (c), and 20% of surgery and illness bills end 25% above the confirmed amount. **Both numbers are guesses.**

# %%
DEPOSIT, DIE, GROW, BY, TS = .30, .03, .20, .25, [*range(25000,26000), *range(61000,64000)]   # seeds used nowhere else. DIE, GROW and BY are guesses
COUNTS = {"deposit": DEPOSIT, "counted": True}
CASES_T = {"no_deposit": ("(a) No deposit, as today", {"deposit": DEPOSIT, "pot": True}), "deposit_rule_unchanged": ("(b) 30% deposit, promise rule unchanged", {"deposit": DEPOSIT}),
           "deposit_rule_counts_the_loan": ("(c) 30% deposit, the rule counts the loan", COUNTS), "animals_die": ("(d) like (c), and 3% of promised animals die", COUNTS), "bills_grow": ("(e) like (c), and 20% of surgery and illness bills grow by 25%", COUNTS),
           "animals_die_no_deposit": ("(d) without a deposit, as the app works today", {"deposit": DEPOSIT, "pot": True})}
RULES_T = {"ours": OURS, "holds_every_ringgit": FULL["pilot"]}
def terms_one(s_):
    b, g_, n_ = market(s_, "pilot"); F = precompute(b, g_, n_, crowd); n = len(b); r1, r2_ = [np.random.default_rng((s_,k)) for k in (26,27)]          # own random numbers: bills and gifts are the same in every row
    more = {"animals_die": {"dies": np.where(r1.random(n) < DIE, r1.random(n), np.nan)}, "bills_grow": {"grows": np.where((b.kind.values < 2) & (r2_.random(n) < GROW), BY, 0.)}}; more["animals_die_no_deposit"] = more["animals_die"]
    return [{"rule": who, "case": k, "seed": s_, "bills": n, **run_pool(b, g_, F=F, terms={**t_, **more.get(k, {})}, **rules_at("pilot")[nm], **pool_of("pilot"))} for who, nm in RULES_T.items() for k, (_, t_) in CASES_T.items()]
T_ = pd.DataFrame(pmap(terms_one, TS)); T_["late"] = T_["promises broken"] > 0; T_["short"] = T_["deposits not paid in full that day"] > 0; T_["either"] = T_.late | T_.short
def avg(x): return {"mean": round(float(np.mean(x)),2), "range": boot(np.asarray(x, float)).round(2).tolist()}
def pools(x): return {"share_%": round(100*float(x.mean()),2), "pools": int(x.sum()), "95%_interval": [round(v,1) for v in sure(int(x.sum()), len(x))]}
out, rows = {k: {"case": nm} for k, (nm, _) in CASES_T.items()}, []
for who, nm in RULES_T.items():
    base = T_[(T_.rule == who) & (T_.case == "no_deposit")].reset_index(drop=True)
    for k in CASES_T:
        x = T_[(T_.rule == who) & (T_.case == k)].reset_index(drop=True); y = out[k][who] = {"yes_in_2_days_%": avg(100*x[YES]), "saved_per_100_bills": avg(x[SAVED]), "pools_late_on_a_due_date": pools(x.late), "pools_that_could_not_pay_a_deposit_that_day": pools(x.short), "pools_ever_late_either_way": pools(x.either),
            "largest_shortfall_RM": round(float(max(x["largest RM short"].max(), x["largest RM short on a deposit"].max()))), "against_no_deposit": {"yes_in_2_days_points": avg(100*(x[YES]-base[YES])), "saved_per_100_bills": avg(x[SAVED]-base[SAVED])}}
        rows.append({"rule": nm, "case": CASES_T[k][0], "yes in 2 days, %": y["yes_in_2_days_%"]["mean"], "against (a), points": y["against_no_deposit"]["yes_in_2_days_points"]["mean"], "5-95% range": y["against_no_deposit"]["yes_in_2_days_points"]["range"], "saved per 100": y["saved_per_100_bills"]["mean"], "against (a)": y["against_no_deposit"]["saved_per_100_bills"]["mean"], "5-95% range ": y["against_no_deposit"]["saved_per_100_bills"]["range"],
                     "pools late on a due date, %": y["pools_late_on_a_due_date"]["share_%"], "pools that could not pay a deposit, %": y["pools_that_could_not_pay_a_deposit_that_day"]["share_%"], "ever late, %": y["pools_ever_late_either_way"]["share_%"], "95% interval": y["pools_ever_late_either_way"]["95%_interval"], "largest shortfall, RM": y["largest_shortfall_RM"]})
def of(who, k): return T_[(T_.rule == who) & (T_.case == k)]
def loans(who):
    x, p = of(who, "deposit_rule_counts_the_loan"), of(who, "no_deposit")["most RM on loan at once"]; k = x["yeses that needed a loan"].sum()
    return {"yeses_that_needed_a_loan_%": round(100*float(k/x["deposits asked"].sum()),1), "average_loan_RM": round(float(x["RM lent for them"].sum()/k)), "average_RM_the_rule_keeps_ready_for_those_bills": round(float(x["RM kept ready for them"].sum()/k)),
            "separate_pot_RM": {"enough_in_half_of_pools": round(float(p.median())), "enough_in_95%_of_pools": round(float(np.percentile(p, 95))), "most": round(float(p.max()))}}
def grown(who):
    x = of(who, "bills_grow"); n, k = x.bills.sum(), x["bills that grew"].sum(); return {"grown_bills_per_100": round(100*float(k/n),1), "RM_unpaid_per_100_bills": round(100*float(x["RM above the confirmed amount"].sum()/n)), "range": [round(float(v)) for v in boot(x[["RM above the confirmed amount","bills"]].values.astype(float), lambda y: 100*y[:,0].sum()/y[:,1].sum())],
            "RM_unpaid_per_grown_bill": round(float(x["RM above the confirmed amount"].sum()/k)), "RM_strangers_could_cover_at_most_per_100_bills": round(100*float(x["RM of it strangers could still cover"].sum()/n))}
METRICS["clinic_terms"] = {"markets": len(TS), "bills_per_market": SIZES["pilot"], "seeds": "25000 to 25999 and 61000 to 63999", "deposit_%": round(100*DEPOSIT), "rest_paid": "on the due date, up to the confirmed amount", "in_the_app_today": False,
    "rules": RULES_T, "change_to_the_rule": "A deposit the pool has lent counts as money gone from the day of the yes until that bill's due date, less what gifts to that bill have already paid back.",
    "guesses": {"promised_animals_that_die_%": round(100*DIE), "surgery_and_illness_bills_that_grow_%": round(100*GROW), "they_grow_by_%": round(100*BY)}, "cases": out, "loans": {k: loans(k) for k in RULES_T}, "bills_that_grow": {**{k: grown(k) for k in RULES_T}, "who_pays_it": "the rescuer, or the clinic if the rescuer cannot"},
    "animals_that_died_per_100_bills": {k: round(100*float(of(k,"animals_die")["animals that died"].sum()/of(k,"animals_die").bills.sum()),1) for k in RULES_T}}
print(f"{len(TS):,} markets of {SIZES['pilot']} bills, the same in every row"); print("Loans in case (c):", json.dumps(METRICS["clinic_terms"]["loans"], indent=1)); print("Above the confirmed amount in case (e):", json.dumps(METRICS["clinic_terms"]["bills_that_grow"], indent=1))
print("Animals that died, per 100 bills posted:", METRICS["clinic_terms"]["animals_that_died_per_100_bills"]); pd.DataFrame(rows).set_index(["rule","case"])

# %% [markdown]
# **Our fast rule can afford the deposit, but only if it counts the loan.** In (c) 32.2% of clinics have a yes within 2 days, against 32.4% without a deposit. That is 0.15 points fewer: a small cost, but not zero. The number of bills saved is the same, 16.3 per 100. Every deposit was paid on the day.
# 0.9% of pools paid late on a due date, against 0.8% without a deposit. So a deposit does not need a pool that holds every ringgit. It does nothing for a clinic with no yes, and two in three still have none within 2 days.
#
# **With the rule unchanged it cannot.** In (b) 13.2% of our pools were late at least once (95% interval 12.1 to 14.2%), and 5.9% of the pools that hold every ringgit. Both rules count plan money that has not come in yet, and here also money that is out on loan. A deposit needs cash today.
#
# **Why it costs so little.** In 64 of 100 yeses, the gifts to that bill already cover the 30%. In the others the loan is RM 47 on average, and the rule already wants RM 160 ready for such a bill in any case. The clinic gets part of that earlier. A yes on the first day always needs a loan.
# There is another way: leave the rule as it is and lend from a separate pot. A pot of RM 168 would be enough in 95 of 100 pools. That is more than the RM 100 the whole pool starts with.
#
# **When an animal dies, the pool pays, and that means other animals pay.** This happens to 1.5 animals per 100 bills. The pool then pays what strangers would have given, and 0.4 fewer bills per 100 are saved. That count still includes the paid bills of animals that died.
# 2.0% of our pools then paid late with a deposit and 2.1% without one. **So with deaths the risk is at our 2% limit, not safely under it.** A pilot should count how many promised animals die, and hold more money back if it is over 3%. With full reserve no pool paid late, but 8 points fewer clinics have an early yes.
#
# **When a bill grows, the rescuer pays.** The pool's numbers in (e) are the same as in (c), because it pays only the confirmed amount. Of every 100 bills posted, 6 have a yes and then end higher, by RM 128 on average. That leaves **RM 751 unpaid per 100 bills**. The rescuer carries it, or the clinic if the rescuer cannot.
# If the clinic confirmed the new amount and people went on giving as before, strangers could cover at most RM 492 of it. We did not test that.
#
# **What we do not know.** The deaths and the growing bills are guesses. We assume that people give the same with a deposit as without one. They may give less to a bill whose clinic already has money.
# And only a clinic can say whether 30% is enough to sign.

# %% [markdown]
# ## 6. Price check
# A guarantee invites padded bills. For each kind of line we learn the usual price (median and spread of the log price) and flag lines far above it for a person to look at.
# The price list is an assumption about Malaysian clinics, to be replaced with real invoices. Baseline: one limit for every kind of line.

# %%
ITEMS = {"Consultation": (50,.25), "X-ray": (130,.28), "Blood test": (140,.30), "Spay or neuter": (230,.30), "Wound cleaning": (90,.35), "Fracture surgery": (1300,.32),
         "Medicine": (65,.45), "Ward stay, per night": (75,.30), "Vaccination": (60,.22), "Deworming": (25,.30), "Drip and fluids": (85,.30), "Skin treatment": (95,.38)}
r = np.random.default_rng(SEED+5); keys = list(ITEMS)
def price_rows(n):
    k = r.integers(0, len(keys), n); med = np.array([ITEMS[x][0] for x in keys])[k]; sg = np.array([ITEMS[x][1] for x in keys])[k]
    heavy = r.standard_t(6, n)*math.sqrt(4/6)            # heavier tails than normal, as in real invoices
    return k, med*np.exp(sg*heavy)
k_tr, p_tr = price_rows(9000); k_te, p_te = price_rows(6000)
PRICE = {}
for j, x in enumerate(keys):
    lp = np.log(p_tr[k_tr == j]); md = np.median(lp); PRICE[x] = [float(md), float(1.4826*np.median(np.abs(lp-md)))]
def zscore(k, p): return np.array([(np.log(v)-PRICE[keys[j]][0])/PRICE[keys[j]][1] for j, v in zip(k, p)])
ZCUT = float(np.quantile(zscore(k_tr, p_tr), .98)); flat = float(np.quantile(p_tr, .98))
rows = [{"line": "honest", "price check": (zscore(k_te,p_te) > ZCUT).mean(), "one limit for all": (p_te > flat).mean()}]
for f in [1.5,2,3,4]: rows.append({"line": f"padded x{f}", "price check": (zscore(k_te,p_te*f) > ZCUT).mean(), "one limit for all": (p_te*f > flat).mean()})
price_tab = pd.DataFrame(rows).set_index("line").round(3); METRICS["price"] = price_tab.reset_index().to_dict("records"); price_tab

# %% [markdown]
# ## 7. Hand check
# A visitor writes on the animal's cone with a finger. A sponsor pays a small amount for each mark drawn by a real hand, so fake marks would take money from the sponsor. The check sees only how the mark
# was drawn (ten numbers from the touch points) and never what it says.
#
# **Both sides are simulated.** We have no recordings of real fingers. People are drawn with the sigma-lognormal model of hand movement: each stroke is a chain of overlapping movements with a
# lognormal speed curve, so the hand slows down in curves. There are several strokes and hesitations. We include people who draw one quick stroke, people with slow or shaky hands, and people on a shared Wi-Fi.
#
# **One shared step comes first.** A slow phone may report 30 points a second and a fast mouse 1,000, and the app reads every point. An earlier version simulated only 60 to 120, and it would have held most people with a fast mouse.
# Now people are simulated at 30 to 1,000 points a second, and the notebook and the app both thin the points to at least 9 ms apart before anything is measured. Half of the simulated people have a very even clock, because
# we assume many screens report at a steady beat.
#
# **The scripts are ours too.** Seven kinds from three families are used for training. An eighth, *copies hand movement*, is never trained on: smooth curves, a speed that starts and ends slowly and drops in bends,
# short rests, and noise. It is about ten lines of code and needs no stolen recording.

# %%
HAND_F = ["start_s","draw_s","rate","path","lifts","speed_cv","pause_share","curve_slow","gap_cv","same_net"]; THIN_MS = 9
def half_up(x): return math.floor(x+.5)                         # JavaScript's Math.round
def tidy(strokes):
    """The app runs this same step on the raw points: round, keep points at least THIN_MS apart (the last point of a stroke takes the place of a closer one),
    drop points where the finger had not moved. After it, a slow phone and a fast mouse look alike."""
    strokes = [s for s in strokes if len(s)]; t0 = strokes[0][0][2] if strokes else 0; out = []
    for s in strokes:
        q = [[half_up(x*10)/10, half_up(y*10)/10, half_up(t-t0)] for x, y, t in s]; k = [q[0]]
        for p in q[1:]:
            if p[2]-k[-1][2] >= THIN_MS: k.append(p)
        if k[-1] is not q[-1]: k[max(1, len(k)-1):] = [q[-1]]
        m = [k[0]]
        for p in k[1:]:
            if max(abs(p[0]-m[-1][0]), abs(p[1]-m[-1][1])) > .25: m.append(p)
        out.append(m)
    return out
def hand_features(strokes, start_ms, same_net):
    """strokes: one list of [x, y, t in ms] per stroke, after tidy(). start_ms: cone shown to first touch. same_net: marks from this network in the last hour, this one included.
    Written as plain loops because the app copies it line by line. A feature that cannot be worked out is 0."""
    strokes = [s for s in strokes if len(s)]; n = sum(len(s) for s in strokes)
    path, gaps, speed, took, turn, turn_speed = 0., [], [], [], [], []
    for s in strokes:
        last = None                                            # the segment before this one: dx, dy, speed
        for a, b in zip(s, s[1:]):
            dx, dy, dt = b[0]-a[0], b[1]-a[1], (b[2]-a[2])/1000
            length = math.sqrt(dx*dx + dy*dy); path += length; gaps.append(dt)
            if dt <= 0: last = None; continue                  # no time passed: no speed
            v = length/dt; speed.append(v); took.append(dt)
            if length == 0: last = None; continue              # no movement: no direction
            if last: turn.append(abs(math.atan2(last[0]*dy - last[1]*dx, last[0]*dx + last[1]*dy))); turn_speed.append((last[2]+v)/2)
            last = (dx, dy, v)
    mean = lambda x: sum(x)/len(x) if x else 0.
    def spread(x): m = mean(x); return math.sqrt(mean([(q-m)**2 for q in x]))
    ratio = lambda p, q: p/q if q > 1e-9 else 0.               # nothing to divide by: 0
    draw = max(0., (strokes[-1][-1][2]-strokes[0][0][2])/1000) if n else 0.
    mv = mean(speed); slow = sum(d for d, v in zip(took, speed) if v < mv/10)
    mt, ms = mean(turn), mean(turn_speed); cov = mean([(p-mt)*(q-ms) for p, q in zip(turn, turn_speed)])
    return [start_ms/1000, draw, ratio(n, draw), path, max(0, len(strokes)-1), ratio(spread(speed), mv), ratio(slow, sum(took)),
            ratio(cov, spread(turn)*spread(turn_speed)), ratio(spread(gaps), mean(gaps)), same_net]

def fit(strokes):
    """Simulation only: move and shrink a drawing until it lies on the cone (400 x 400)."""
    P = np.vstack([s[:,:2] for s in strokes]); lo, size = P.min(0), max(1, np.ptp(P, 0).max()/360); shift = np.clip(lo, 10, 390-np.ptp(P, 0)/size)
    return [np.column_stack([(s[:,:2]-lo)/size+shift, s[:,2]-strokes[0][0,2]]) for s in strokes]
def any_rate(r): return math.exp(r.uniform(math.log(30), math.log(1000)))         # points a second: old phones to gaming mice
def ticks(r, T, hz, jitter): g = np.maximum(.2, 1000/hz*(1+jitter*r.standard_normal(int(T*hz/1000)+3))); t = np.cumsum(g); return t[t < T] if (t < T).sum() > 1 else t[:2]
def person(r, who="usual", hz=None):
    """Sigma-lognormal hand: each stroke is a chain of overlapping movements, each with a lognormal speed curve along an arc."""
    hz, jitter = hz or any_rate(r), r.choice([r.uniform(0, .03), r.uniform(.03, .25)]); pace = r.lognormal(0, .25)*{"slow or shaky": 2.2, "one quick stroke": .6}.get(who, 1); shake = r.uniform(.8, 2.5) if who == "slow or shaky" else r.uniform(0, .5)
    t, at, out = 0., r.uniform(60, 340, 2), []
    for _ in range(1 if who == "one quick stroke" else 1+r.poisson(2)):
        k = 1+r.poisson(.6 if who == "one quick stroke" else 2.2); D, mu, sg = r.lognormal(4.1, .5, k), np.log(.3*pace*r.lognormal(0, .2, k)), r.uniform(.2, .45, k)
        t0 = np.concatenate([[0], np.cumsum(np.exp(mu)*r.uniform(.6, 1.1, k))[:-1]]); hold = r.random(k) < .08; t0 = t0+np.cumsum(hold*r.lognormal(-.6, .5, k))      # hesitation
        ang = r.uniform(0, 2*np.pi)+np.cumsum(r.normal(0, 1.4, k)); arc = r.normal(0, 1.1, k); arc = np.where(np.abs(arc) < .02, .02, arc)
        ms = np.concatenate([[0], ticks(r, 1000*(t0+np.exp(mu+2.3*sg)).max(), hz, jitter)]); tau = np.maximum(ms[:,None]/1000-t0, 1e-9); c = special.ndtr((np.log(tau)-mu)/sg)
        xy = np.column_stack([(D*(np.sin(ang+arc*c)-np.sin(ang))/arc).sum(1), (D*(np.cos(ang)-np.cos(ang+arc*c))/arc).sum(1)])
        xy += shake*np.sin(2*np.pi*r.uniform(5, 9)*ms/1000+r.uniform(0, 6, 1))[:,None]*r.normal(0, 1, 2) + r.normal(0, .12, xy.shape)
        out.append(np.column_stack([at+xy, t+ms])); t += ms[-1]+1000*r.lognormal(-1, .5); at = at+xy[-1]+r.normal(0, 55, 2)
    return fit(out)
def noisy(r, xy, ms): return np.column_stack([xy+r.normal(0, r.uniform(0, .3), xy.shape), ms])          # a script adds its own shake to every point
def steady(r, shapes, wobble=False):
    """A script draws the given shapes at one constant speed, or at a speed that goes up and down for no reason."""
    hz, jitter, v = any_rate(r), r.choice([0, r.uniform(.02, .25)]), r.uniform(200, 900); t, out = 0., []
    for xy in shapes:
        L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(xy, axis=0).T))]); ms = np.concatenate([[0], ticks(r, 1000*max(L[-1],20)/v, hz, jitter)]); u = np.linspace(0, 1, len(ms))
        if wobble: w = np.exp(r.uniform(.4, 1.1)*np.sin(2*np.pi*(r.uniform(1, 4)*u+r.random()))+r.normal(0, .15, len(u))); u = np.cumsum(w)-w[0]; u /= u[-1]
        d = u*L[-1]; out.append(noisy(r, np.column_stack([np.interp(d, L, xy[:,0]), np.interp(d, L, xy[:,1])]), t+ms)); t += ms[-1]+r.uniform(50, 800)
    return fit(out)
def curve(r):
    u = np.linspace(0, r.uniform(.6, 1.6)*np.pi, 80); a, b, p = r.uniform(30, 130), r.uniform(30, 130), r.uniform(0, 6)
    return r.uniform(100, 300, 2)+np.column_stack([a*np.cos(u*r.integers(1, 3)+p), b*np.sin(u*r.integers(1, 4))])
def copies_a_hand(r):
    """What a careful cheater could write in ten minutes, with no stolen recording: smooth curves, a speed that starts and ends slowly, slower in bends, short rests, noise."""
    out, t = [], 0.
    for _ in range(1+r.poisson(1.5)):
        xy = curve(r); step = np.diff(xy, axis=0); d = np.hypot(*step.T); bend = np.abs(np.gradient(np.unwrap(np.arctan2(step[:,1], step[:,0]))))/np.maximum(d, 1e-6)
        dt = d/((np.sin(np.pi*np.linspace(0, 1, len(d)))+.05)*(bend+.003)**(-1/3)); dt *= r.uniform(.6, 2.)/dt.sum()
        for _ in range(r.poisson(.7)): dt[r.integers(len(dt))] += r.lognormal(-1.2, .5)
        T = 1000*np.concatenate([[0], np.cumsum(dt)]); ms = np.concatenate([[0], ticks(r, T[-1], any_rate(r), r.uniform(.02, .25))])
        out.append(noisy(r, np.column_stack([np.interp(ms, T, xy[:,0]), np.interp(ms, T, xy[:,1])]), t+ms)); t += T[-1]+1000*r.lognormal(-1, .5)
    return fit(out)
def replay(r, tape): e = r.uniform(0, .3); return [np.column_stack([q[:,:2]+r.normal(0, e, (len(q),2)), q[:,2]+r.integers(-1, 2, len(q))*(np.arange(len(q)) > 0)]) for q in tape]
def dump(r, s): n = sum(map(len, s)); t = np.sort(r.uniform(0, r.uniform(5, 80), n)); return [np.column_stack([q[:,:2], x]) for q, x in zip(s, np.split(t, np.cumsum([len(q) for q in s])[:-1]))]
WHO, WHO_P = ["usual","one quick stroke","slow or shaky","shared Wi-Fi"], [.74,.08,.08,.10]
FAMILY = {"instant dump": "dump", "straight lines, constant speed": "computed speed", "smooth curves, constant speed": "computed speed", "smooth curves, faked wobble": "computed speed", "human shape, constant speed": "computed speed",
          "replay, many networks": "replay", "script on one network": "replay"}; FAKE = list(FAMILY); COPY = "copies hand movement (never trained on)"
def drawing(kind, r, tapes, hz=None):
    """One mark as raw points: (strokes, start_ms, same_net). Replays copy the wait too; six in ten of the other scripts also wait like a person."""
    start = int(1000*(r.lognormal(1.3, .6) if kind in WHO+[COPY] or "network" in kind or r.random() < .6 else r.uniform(.03, .6))); net = 1+r.poisson(.4)
    if kind in WHO: return person(r, kind, hz), start, net+(r.poisson(9) if kind == "shared Wi-Fi" else 0)
    if kind == "instant dump": s = dump(r, person(r))
    elif kind.startswith("straight"): s = steady(r, [r.uniform(20, 380, (2,2)) for _ in range(1+r.poisson(2))])
    elif kind.startswith("smooth"): s = steady(r, [curve(r) for _ in range(1+r.poisson(1.2))], "wobble" in kind)
    elif kind.startswith("human"): s = steady(r, [q[:,:2] for q in person(r) if len(q) > 2] or [curve(r)])
    elif kind == COPY: s = copies_a_hand(r)
    else: s = replay(r, tapes[r.integers(len(tapes))]); net += r.poisson(30) if "one network" in kind else 0
    return s, start, net
def measure(d): return hand_features(tidy(d[0]), *d[1:])
def marks(seed, n=1500, share=.3):
    r = np.random.default_rng(seed); tapes = [person(r) for _ in range(25)]                    # the script's stolen recordings, new ones in every set
    kinds = list(r.choice(WHO, int(n*(1-share)), p=WHO_P)) + [k for k in FAKE for _ in range(int(n*share/len(FAKE)))] + [COPY]*100
    D_ = [drawing(k, r, tapes) for k in kinds]; small = lambda d: d if sum(map(len, d[0])) <= 300 else None      # small ones are kept for the browser test
    return [(np.array([measure(d) for d in D_], float), np.array(kinds), [small(d) for d in D_])]
def people(a): seed, n, kind, hz = a; r = np.random.default_rng(seed); return [(hz, k, measure(drawing(k, r, None, hz))) for k in ([kind]*n if kind else r.choice(WHO, n, p=WHO_P))]

# %% [markdown]
# **Two candidates, one budget.** Each may hold at most 2% of **any** group of people, measured on a validation set. The budget is per group, because a limit that is fair on average can still fall on people with shaky hands.
# - **Four plain limits.** Hold a mark if its speed is too even, its clock is too even, it was drawn faster than a hand moves, or its network sent too many marks in an hour. They are set by looking at people only, never at scripts.
#   (An older limit on points a second says nothing after thinning. The limit on the hand's average speed takes its place.)
# - **A trained model.** Gradient boosting on all ten numbers, trained on people and the seven kinds of script.
#
# The last column is the hard test for the model: the whole **family** of that script was left out of training. The cut values of the limits come from people only. But we chose which four things to measure after seeing our own scripts, so that column is a little kind to the limits too.
#
# **Rule, fixed before the test set:** the app uses the limits if they hold at least as many scripts from unseen families as the model does, and are not harder on slow or shaky hands (by more than half a point). If not, it uses the model.

# %%
sets = {}
for name_, part in zip(["train"]*4+["cut"]*4+["test"]*8, pmap(marks, range(130,146))): sets.setdefault(name_, []).append(part)
(Xg, lg, _), (Xv, lv, _), (Xt, lt, Dt) = [(np.vstack([p[0] for p in q]), np.concatenate([p[1] for p in q]), [d for p in q for d in p[2]]) for q in sets.values()]
is_person = lambda l: np.isin(l, WHO); Xg, lg = Xg[lg != COPY], lg[lg != COPY]; col = HAND_F.index; BUDGET = .02
group = {k: np.array([x for _, k_, x in q], float) for k, q in zip(WHO, np.array_split(np.array(pmap(people, [(150+10*i+j, 500, k, None) for i, k in enumerate(WHO) for j in range(4)]), dtype=object), 4))}      # 2,000 of each group of people, for the limits
KNOBS = {"speed_cv": (lambda X: X[:,col("speed_cv")], "min"), "gap_cv": (lambda X: X[:,col("gap_cv")], "min"), "speed": (lambda X: X[:,col("path")]/np.maximum(X[:,col("draw_s")], .001), "max"), "same_net": (lambda X: X[:,col("same_net")], "max")}
def limits(q): return {k: float(min(np.quantile(f(X), q) for X in group.values()) if side == "min" else max(np.quantile(f(X), 1-q) for X in group.values())) for k, (f, side) in KNOBS.items()}
def breaks(X, L): return np.column_stack([f(X) < L[k] if side == "min" else f(X) > L[k] for k, (f, side) in KNOBS.items()])
RULE = [L for L in map(limits, np.arange(.001, BUDGET+.0001, .001)) if max(breaks(X, L).any(1).mean() for X in group.values()) <= BUDGET][-1]      # the strictest limits inside the budget
RULE = {k: float(f"{v:.4g}") for k, v in RULE.items()}; rule_t = breaks(Xt, RULE)
def new_guard(): return HistGradientBoostingClassifier(max_iter=60, learning_rate=.1, max_leaf_nodes=8, min_samples_leaf=30, l2_regularization=3, random_state=SEED)
def train_guard(use):
    g = new_guard().fit(Xg[use], ~is_person(lg[use])); s_ = lambda X: g.predict_proba(X)[:,1]; return s_, max(float(np.quantile(s_(X), 1-BUDGET)) for X in group.values())      # the same budget
score_g, GCUT = train_guard(np.ones(len(lg), bool)); unseen = {fam: train_guard(~np.isin(lg, [k for k in FAKE if FAMILY[k] == fam])) for fam in dict.fromkeys(FAMILY.values())}; rows = []
for k in ["all people"]+WHO+FAKE+[COPY]:
    on = is_person(lt) if k == "all people" else lt == k; row = {"mark": k, "n": int(on.sum()), "simple rule": rule_t[on].any(1).mean(), "guard": (score_g(Xt[on]) > GCUT).mean()}
    if k in FAKE: s_, c_ = unseen[FAMILY[k]]; row["guard, kind never seen"] = (s_(Xt[on]) > c_).mean()
    rows.append({**row, **{f"limit: {n_}": rule_t[on][:,j].mean() for j, n_ in enumerate(KNOBS)}})
guard_tab = pd.DataFrame(rows).set_index("mark").round(3); METRICS["guard"] = guard_tab.reset_index().to_dict("records"); METRICS["guard_cut"] = GCUT; METRICS["guard_limits"] = RULE
new_kinds, slow = guard_tab.loc[FAKE], guard_tab.loc["slow or shaky"]
USE_LIMITS = bool(new_kinds["simple rule"].mean() >= new_kinds["guard, kind never seen"].mean() and slow["simple rule"] <= slow["guard"]+.005); METRICS["guard_used"] = "four plain limits" if USE_LIMITS else "trained model"
assert USE_LIMITS, "the app only knows the four limits: export the model again before using it"
print("limits:", RULE, "| used in the app:", METRICS["guard_used"]); print("Share of marks held back (low is good for people, high is good for scripts)")
guard_tab.rename(columns={"simple rule": "four plain limits", "guard": "trained model", "guard, kind never seen": "model, family never seen"})

# %%
RATES = [30,60,90,120,144,180,240,360,500,1000]; seen = pmap(people, [(1000+10*i+j, 500, None, hz) for i, hz in enumerate(RATES) for j in range(4)]); XQ = np.array([x for *_, x in seen], float); hz_, who_ = np.array([h for h, *_ in seen]), np.array([k for _, k, _ in seen])
rq, gq = breaks(XQ, RULE).any(1), score_g(XQ) > GCUT
rate_tab = pd.DataFrame([{"points a second": h, "people": int((hz_ == h).sum()), "four plain limits": rq[hz_ == h].mean(), "same, slow or shaky hands": rq[(hz_ == h) & (who_ == "slow or shaky")].mean(), "trained model": gq[hz_ == h].mean(), "trained model, slow or shaky hands": gq[(hz_ == h) & (who_ == "slow or shaky")].mean()} for h in RATES]).set_index("points a second").round(3)
METRICS["guard_by_rate"] = rate_tab.reset_index().to_dict("records"); sl_ = who_ == "slow or shaky"
METRICS["guard_slow_all_rates"] = {"people": int(sl_.sum()), "four plain limits": round(float(rq[sl_].mean()), 4), "trained model": round(float(gq[sl_].mean()), 4)}; print("Slow or shaky hands, all rates together:", METRICS["guard_slow_all_rates"]); print("Share of people held, by how fast their screen or mouse reports"); rate_tab

# %% [markdown]
# **The app uses the four plain limits.** The model is better at what it was trained on: it holds 90% of the scripts with a faked uneven speed, and the limits hold 34%. But a cheater does not send us training data. With the family left out, the model
# holds between 0% and 69% of each kind. The limits hold between 85% and 100% of five kinds, 34% of the faked uneven speed, and none of the replays from many networks. They are also kinder to people with slow or shaky hands: 0.4% held against 1.6% in the first table, and 1.3% against 2.2% in the second, which has more of them.
#
# **People.** The limits hold 0.3% of all people, 1.7% of those who draw one quick stroke, and 1.2% of those on a shared Wi-Fi. By device speed it is between 0.1% and 1.8%, highest at 30 points a second. One corner stays hard on people: one quick stroke on a device that slow with a perfectly even clock. For slow or shaky hands it reaches 2.5% at one device speed.
# The limit on an even clock holds few scripts by itself. It looked much stronger while our simulated people all had uneven clocks.
# A single dot is held too, because it has no movement to measure.
#
# **What this check does not do.** It stops careless scripts. It does **not** stop someone who copies hand movement: 98% of the marks from our own ten-line script pass, and so does every replay of a stolen recording sent from many networks.
# The real protection is elsewhere: a sign-in, one mark per person and cone, refusing a repeated drawing, and the sponsor's daily limit, which caps the loss whatever happens. And being held must cost a person nothing: the mark stays on the cone,
# and only the sponsor is not charged.

# %% [markdown]
# ## 8. Money: what 1,000 monthly users could bring, and what they cost
# No live data exists, so this is guesses multiplied, not a measurement. **Of all the guesses about people, only one has a source:** about 1.6% of visitors give. That is the reported average for all nonprofits (M+R Benchmarks 2026, read through secondary sources, mostly US charities).
# Every other share, and every ringgit amount a person or a sponsor pays, is our own guess. The newest guesses are how many people who drew on a cone come back when it comes off, how many of those pay, how many people who drew are signed in to PetFinder.my, and how many ask for news. No sponsor has agreed to anything.
# - **Each row is the middle guesses multiplied**, so you can check it by hand. Rows are rounded to whole ringgit, and the total is the sum of the rows you see.
# - The line under the total comes from a simulation. It draws every guess at random between its low and its high value, 20,000 times. Values near the middle come up more often.
# - Fees on bill lines and other gifts: 1.0% (DuitNow QR, CHIP's public price page, read 22 Dec 2026; FPX on the same page is RM 1.00 flat).
# - A monthly plan is collected by bank direct debit. We **assume** a flat RM 1.00 each time. We have no quote for it. On a plan of RM 10 that is 10%.
# - The sponsor pays only for marks by signed-in PetFinder.my members. That money goes to PetFinder.my's running costs. Everything else goes to animals.
# - **Messages are a cost.** People come back because a message tells them. E-mail and a calendar entry cost nothing and are the default. The row counts as if everyone who asks for news picks WhatsApp instead, and gets one message on day 4 and one on day 10. People who paid also hear when the bill closes: less than RM 1 more.
#   We found a list price of RM 0.0564 for a WhatsApp utility message in Malaysia on two third-party pages in December 2026. It must be checked against Meta's own rate card. If Meta counted these as marketing messages, the price on those pages is about six times higher, the row would be about RM 62, and the sponsor would no longer cover it. Then the app should send e-mail only. PetFinder.my pays for messages, out of the sponsor's money.
# - **Not counted:** the payment provider's monthly fee, and staff time.
# - We do **not** assume that drawing makes more visitors pay on their first visit. The last row of the last table shows the total if it did.

# %%
r = np.random.default_rng(SEED); S = 20000; U = 1000
ASSUME = {"share of visitors who pay a line": (.006,.016,.03), "RM per line gift": (15,28,45), "share on a monthly plan": (.002,.006,.015), "RM per plan": (10,20,30),
          "share of visitors who draw a mark": (.08,.18,.35), "share of them who pass the cone on": (.05,.15,.35), "friends who open each one": (.5,1.2,3), "share of those who pay": (.01,.025,.06), "RM per friend's gift": (10,20,35),
          "marks per person who draws": (1,1.3,2.5), "sponsor's RM per mark": (.05,.12,.30)}
draw = {k: r.triangular(*x, S) for k, x in ASSUME.items()}; a_ = lambda k: draw[k]
line_rm = r.binomial(U, a_("share of visitors who pay a line")) * a_("RM per line gift")
plans = r.binomial(U, a_("share on a monthly plan")); plan_rm = plans * a_("RM per plan")
hands = r.binomial(U, a_("share of visitors who draw a mark"))
friend_rm = r.binomial(r.poisson(hands*a_("share of them who pass the cone on")*a_("friends who open each one")), a_("share of those who pay")) * a_("RM per friend's gift")
more_rm = r.binomial(U, 1.5*a_("share of visitors who pay a line")) * a_("RM per line gift")            # 1.6% becomes 2.4%
# Newer guesses have their own random numbers, so the rows above do not move when a guess is added
NEWER = {"share of people who drew that come back by day 10": (.10,.30,.50), "share of those who pay when they come back": (.02,.05,.10), "RM per gift on coming back": (10,20,35), "share of people who drew that are signed in to PetFinder.my": (.3,.6,.9)}
r2 = np.random.default_rng(SEED+1); draw.update({k: r2.triangular(*x, S) for k, x in NEWER.items()}); ASSUME.update(NEWER)
back_rm = r2.binomial(r2.binomial(hands, a_("share of people who drew that come back by day 10")), a_("share of those who pay when they come back")) * a_("RM per gift on coming back")
held_ = guard_tab.loc["all people","simple rule"]; signed = r2.binomial(hands, a_("share of people who drew that are signed in to PetFinder.my"))
mark_rm = signed*a_("marks per person who draws")*(1-held_)*a_("sponsor's RM per mark")                   # only marks of signed-in members; marks the check wrongly holds are not paid
# Messages, again with their own random numbers. We assume that everyone who asks for news picks WhatsApp. E-mail and a calendar entry cost nothing
MESSAGES = {"share of people who drew that ask for news": (.2,.5,.8), "messages to each person who asks": (2,2,3), "RM per WhatsApp message": (.04,.0564,.10)}
r3 = np.random.default_rng((SEED,3)); draw.update({k: r3.triangular(*x, S) for k, x in MESSAGES.items()}); ASSUME.update(MESSAGES)
msg_rm = r3.binomial(hands, a_("share of people who drew that ask for news"))*a_("messages to each person who asks")*a_("RM per WhatsApp message")
PLAN_FEE, CUT = 1., .01; plan_net = np.maximum(0, plan_rm-PLAN_FEE*plans); animals = (1-CUT)*(line_rm+friend_rm+back_rm) + plan_net          # RM 1 for each monthly debit, 1% for the rest
q = lambda x: [round(float(v)) for v in np.percentile(x, [10,50,90])]
money = pd.DataFrame({"Bill lines paid": q(line_rm), "Monthly plans": q(plan_rm), "Monthly plans, after RM 1 each time": q(plan_net), "Writers who come back and pay": q(back_rm), "Friends who open a passed cone and pay": q(friend_rm), "Sponsor, per real hand-drawn mark": q(mark_rm), "Messages, a cost (low = most expensive)": q(-msg_rm), "For animals, after fees": q(animals),
                      "Total after fees": q(animals+mark_rm-msg_rm), "Total if drawing raised payers from 1.6% to 2.4%": q(animals+mark_rm-msg_rm+(1-CUT)*(more_rm-line_rm))}, index=["low (10%)","middle","high (90%)"]).T
METRICS["money_rm_per_1000"] = {k: v for k, v in zip(money.index, money.values.tolist())}; METRICS["money_assumptions"] = {**{k: list(x) for k, x in ASSUME.items()}, "RM taken by the bank for each monthly debit": PLAN_FEE, "share taken from line and friend gifts": CUT}
# The plain table: one number for each guess, multiplied. The words and the number of a row come from the same list, each row is rounded to whole ringgit, and the total is the sum of the rounded rows.
DREW = ("share of visitors who draw a mark", "write on a cone"); PLANS = ("share on a monthly plan", "have a monthly plan")
def plain_table(g):
    show = lambda k: f"{100*g[k]:g}%" if k.startswith("share") else f"RM {g[k]:g}" if "RM" in k else f"{g[k]:g}"
    def row(name, *steps, sign=1): return [name, " x ".join([f"{U:,} users"] + [f"{show(k)} {words}".strip() for k, words in steps]), sign*U*math.prod(g[k] for k, _ in steps)]
    t = [row("Part of a bill line", ("share of visitors who pay a line","pay"), ("RM per line gift","")), row("Monthly plans", PLANS, ("RM per plan","")),
         row("Writers who come back when the cone comes off", DREW, ("share of people who drew that come back by day 10","come back by day 10"), ("share of those who pay when they come back","pay"), ("RM per gift on coming back","")),
         row("Friends who open a passed cone", DREW, ("share of them who pass the cone on","pass it on"), ("friends who open each one","friends open it"), ("share of those who pay","pay"), ("RM per friend's gift","")),
         row("Sponsor, per real mark", DREW, ("marks per person who draws","marks each"), ("share of people who drew that are signed in to PetFinder.my","are signed in to PetFinder.my"), ("sponsor's RM per mark","a mark")),
         row("Messages", DREW, ("share of people who drew that ask for news","ask for news"), ("messages to each person who asks","messages (day 4 and day 10)" if g["messages to each person who asks"] == 2 else "messages"), ("RM per WhatsApp message","a WhatsApp message"), sign=-1)]
    gifts_ = t[0][2]+t[2][2]+t[3][2]; n_plans = row("", PLANS)[2]; t.append(["Bank fees", f"{CUT:.0%} of RM {gifts_:.0f} in gifts, and RM {PLAN_FEE:g} for each of {n_plans:g} plans", -(CUT*gifts_ + PLAN_FEE*n_plans)])
    t = [[n_, how, round(x)] for n_, how, x in t]; return t, sum(x for *_, x in t), sum(x for n_, _, x in t if n_.split()[0] in ("Writers","Friends","Sponsor,","Messages"))
plain, TOTAL, CONE = plain_table({k: x[1] for k, x in ASSUME.items()}); RANGE = [q(animals+mark_rm-msg_rm)[k] for k in (0,2)]
# Every guess at its worst end: low for income, high for the cost of messages. The share who write is in both, so we try both ends of it and keep the lower total
worst = {k: x[2] if k in MESSAGES else x[0] for k, x in ASSUME.items()}; tried = {w: plain_table({**worst, DREW[0]: w}) for w in (ASSUME[DREW[0]][0], ASSUME[DREW[0]][2])}; W_LOW = min(tried, key=lambda w: tried[w][1]); low_rows, ALL_LOW, CONE_LOW = tried[W_LOW]
METRICS["money_plain"] = {"rows": plain, "total": TOTAL, "range": RANGE, "all_low": ALL_LOW, "from_the_cone": CONE, "all_low_rows": low_rows, "all_low_share_who_write": W_LOW, "all_low_if_the_fewest_write": tried[ASSUME[DREW[0]][0]][1], "from_the_cone_all_low": CONE_LOW,
    "messages_cost_more_than_the_sponsor_pays": round(float((msg_rm > mark_rm).mean()),3)}
pd.set_option("display.max_colwidth", None); print("The guesses (only the 1.6% has a source; the price of a message is a list price we still have to check):"); print(pd.DataFrame(ASSUME, index=["low","middle","high"]).T.to_string())
pd.DataFrame(plain + [["Total", "all rows added up", TOTAL], ["10% to 90% range of the total", "simulation: every guess drawn at random between low and high, 20,000 times", f"{RANGE[0]} to {RANGE[1]:,}"]], columns=["what","middle guesses multiplied","RM a month"]).set_index("what")

# %%
print(f"If every guess is at its worst end at the same time, the total is RM {ALL_LOW} a month.")
print(f"RM {CONE} a month exists only because of the cone: writers who come back, friends and the sponsor, less the messages.")
print(f"In {(msg_rm > mark_rm).mean():.0%} of the simulated cases the messages cost more than the sponsor pays.\n")
fee = pd.DataFrame({"gift RM": [5,10,20,50]}); fee["RM 1 flat takes %"] = 100*1/fee["gift RM"]; fee["DuitNow QR takes %"] = 1.0; print(fee.to_string(index=False))
print("\nHow far each row can move, RM a month per 1,000 users. Lows and highs do not add up, because everything does not go badly, or well, at once."); money[["low (10%)","high (90%)"]]

# %% [markdown]
# **Reading the money tables.** The middle guesses give RM 634 a month for 1,000 monthly users, after bank fees and messages: RM 627 for animals and RM 7 for PetFinder.my (RM 17 from the sponsor, less RM 10 for messages). The range is wide, RM 488 to RM 1,109. The middle of the simulation is RM 754. It is higher than the table because most guesses
# have more room above the middle than below it. We quote the lower number, because anyone can check it by hand.
#
# **If everything goes badly at once, RM 36 is left.** In that case every income guess is at its low end and every guess about messages at its high end. The share who write is then at its high end too (35%), because each person who writes would cost more in messages than they bring. With 8% writing it would be RM 91.
# The cone itself would cost RM 71 more than it brings. When messages cost more than the sponsor pays, PetFinder.my must pay the difference, or send e-mail only.
#
# **The first thing a pilot must measure is the return rate:** how many people who drew on a cone come back when it comes off. We guess 30% by day 10. Nobody has measured it. That row is RM 54 in the table, and between RM 16 and RM 153 in 8 of 10 simulated cases. Whether the pool can reach the break-even in section 5 depends on it too. A guarantee
# may make people give less, and only people who come back or bring a friend can win that back. The second thing to measure is how many of them are signed in, because the sponsor pays for nobody else.

# %% [markdown]
# ### When does hosting stop being free?
# The forecasts run in the visitor's browser, so they never cost anything on a server. Only a shared cone that stays open on a screen asks the server again and again.
# - **Facts from Cloudflare's public documentation, December 2026:** the free plan allows 100,000 Worker requests a day, and 100,000 Durable Object requests a day. (A Worker answers the visitor. A Durable Object is the small room that keeps one shared cone.) The paid plan starts at US$5 a month.
# - **Facts from our code:** opening the page is one Worker request. Then the page asks once for each of this visitor's last 8 shared cones. While one shared cone is on the screen, it asks every 4 seconds for the first 40 times that nothing is new, then every 20 seconds.
#   When the visitor goes to another tab, it stops. When they come back, it asks at once and starts again with every 4 seconds. Each time is one request to the Worker and one to the room.
# - **Guesses:** 30% of users have one shared cone, open it and keep it on the screen for 4 minutes. Everyone else causes 1 request. The busiest day has one fifth of the month's visits. **The guess that matters most: each user comes once a month.** We also show 2 and 4 visits.

# %%
FREE_A_DAY, PAID_USD, SHARE_OPEN, MINUTES_OPEN, BUSIEST, VISITS = 100_000, 5, .30, 4, .20, (1,2,4)                 # two facts, then the guesses
def looks(sec, busy=False): return 1 + (sec//4 if busy else min(40, sec//4) + max(0, sec-160)//20)      # how often one open cone asks. busy: something new arrives all the time, or the visitor keeps coming back to the tab, so it never slows down
def hosting(busy, visits=1, cones=1):
    room_ = looks(60*MINUTES_OPEN, busy)+cones-1; of_rooms = U*visits*SHARE_OPEN*room_; worker = U*visits+of_rooms; most_ = FREE_A_DAY/(BUSIEST*max(worker, of_rooms)/U)
    return {"times_one_open_cone_asks": room_, "worker_requests_per_1000_users_a_month": round(worker), "durable_object_requests_per_1000_users_a_month": round(of_rooms), "worker_requests_on_the_busiest_day_per_1000_users": round(BUSIEST*worker), "monthly_users_inside_the_free_limit": int(most_), "rounded_down": int(most_//5000*5000) if most_ >= 20000 else int(most_//500*500)}
METRICS["hosting"] = {"facts": {"free_requests_a_day_worker": FREE_A_DAY, "free_requests_a_day_durable_objects": FREE_A_DAY, "paid_plan_from_USD_a_month": PAID_USD, "source": "Cloudflare's public documentation, December 2026"},
    "guesses": {"share_who_open_a_shared_cone": SHARE_OPEN, "minutes_it_stays_open": MINUTES_OPEN, "share_of_the_month_on_the_busiest_day": BUSIEST, "visits_per_user_a_month": 1}, "quiet_cones": hosting(False), "busy_cones": hosting(True), "by_visits_per_user_a_month": {str(v): hosting(False, v) for v in VISITS}, "each_has_8_shared_cones": hosting(False, cones=8)}
METRICS["hosting"]["free_up_to_about_monthly_users"] = METRICS["hosting"]["quiet_cones"]["rounded_down"]
print(f"If each user comes once a month, hosting is free up to about {METRICS['hosting']['free_up_to_about_monthly_users']:,} users. After that it starts at US${PAID_USD} a month.")
pd.DataFrame({**{f"{v} visit{'s'*(v > 1)} a month": hosting(False, v) for v in VISITS}, "1 visit, never slows down": hosting(True), "1 visit, 8 shared cones": hosting(False, cones=8)})

# %% [markdown]
# **Free up to about 30,000 users a month, if each of them comes once.** Then 1,000 users cause 14,500 requests to the Worker, and 2,900 of them on the busiest day. The limit of 100,000 is reached at about 34,000 users. We round down to 30,000. **But the whole idea is that people come back.** With 2 visits a month each, the limit is about 17,000 users. With 4 visits it is about 8,500.
# If the page never slows down, because friends write all the time or the visitor keeps coming back to the tab, one visit a month gives about 25,000. If each of these users has 8 shared cones, it is still about 30,000. Above the limit, hosting costs from US$5 a month. All of this rests on guesses. Nobody has measured how people use a shared cone.

# %% [markdown]
# ## 9. Export for the browser
# The trees are written to one JSON file. The app walks them in plain JavaScript, so a forecast costs nothing on a server. We also save test rows with Python's answers;
# the app's tests check that JavaScript gives the same numbers.

# %%
def export_hgb(m, names_):
    trees = []
    for it in m._predictors:
        row = []
        for p in it:
            nd = p.nodes
            row.append({"f": [-1 if l else int(f) for l, f in zip(nd["is_leaf"], nd["feature_idx"])], "t": [0 if l else float(f"{x:.6g}") for l, x in zip(nd["is_leaf"], nd["num_threshold"])],
                        "l": nd["left"].astype(int).tolist(), "r": nd["right"].astype(int).tolist(), "v": [float(f"{x:.5g}") if l else 0 for l, x in zip(nd["is_leaf"], nd["value"])]})
        trees.append(row)
    return {"features": names_, "base": [float(x) for x in np.ravel(m._baseline_prediction)], "trees": trees}
def predict_export(e, X):
    out = np.tile(np.array(e["base"]), (len(X),1))
    for i, x in enumerate(X):
        for it in e["trees"]:
            for k, tr in enumerate(it):
                j = 0
                while tr["f"][j] >= 0: j = tr["l"][j] if x[tr["f"][j]] <= tr["t"][j] else tr["r"][j]
                out[i,k] += tr["v"][j]
    if out.shape[1] == 1: return 1/(1+np.exp(-out[:,0]))
    z = np.exp(out-out.max(1, keepdims=True)); return z/z.sum(1, keepdims=True)
models = {"care": export_hgb(care_model, CARE_F), "crowd": export_hgb(crowd, CROWD_F)}
rr = np.random.default_rng(3); check = {}
# Test rows go into the public repo, so every column is shuffled on its own: no row describes a real animal from the contest data.
def unlink(X): return np.column_stack([rr.permutation(c) for c in np.asarray(X).T])
for name, m, X in [("care", care_model, Xc.values), ("crowd", crowd, Xte)]:
    S_ = unlink(X[rr.choice(len(X), 200, replace=False)]); full = m.predict_proba(S_); full = full if name == "care" else full[:,1]
    err = np.abs(predict_export(models[name], S_)-full).max(); assert err < 2e-3, (name, err); check[name] = {"X": S_.tolist(), "y": full.tolist()}
    print(f"{name}: export matches scikit-learn, largest difference {err:.1e}")
# More fixtures: shortfalls for test bills on day 2 with one full underwriting decision, a small pool where the ceiling decides, and raw drawings for the hand check
b2 = te_b[(te_b.due > 2) & (G[te_b.index][:,:2].sum(1) < te_b.total)].head(60).copy()
for c_ in ("age","photos","is_cat","p_long"): b2[c_] = rr.permutation(b2[c_].values)
g2, n2 = G[b2.index][:,:2], N[b2.index][:,:2]; gap2 = b2.total.values-g2.sum(1)
m2, v2, p2 = forecast(crowd, crowd_row(b2, g2.sum(1), n2.sum(1), g2.sum(1), 2, np.zeros(len(b2))), gap2); left2, long2 = (b2.due-2).values, b2.p_long.values >= .4; MORNING = b2, g2, n2, gap2, m2, v2, p2, left2, long2
def fixture(open_, prom, cash, inflow, ceiling=1., urgent=None, morning=None):
    """One day's decision: the bills, their forecasts, and what the pool accepts. The first `n_open` bills are waiting, the rest are promised."""
    b2, g2, n2, gap2, m2, v2, p2, left2, long2 = morning or MORNING
    o, p, k = list(open_), list(prom), list(open_)+list(prom); lim = gap2*ceiling
    acc = underwrite(m2[o], v2[o], lim[o], 1-p2[o], long2[o], left2[o], m2[p], v2[p], lim[p], left2[p], cash, inflow, 99, Z, .15, .5, LAM, None if urgent is None else urgent[o])
    bills_ = [dict(total=float(b.total), raised=float(g.sum()), gap=float(b.total-g.sum()), gifts=int(n_.sum()), last3=float(g.sum()), elapsed=2, days_left=int(b.due-2), followers=int(b.followers), photos=int(b.photos),
        is_cat=int(b.is_cat), age=float(b.age), kind=KINDS[b.kind]) for b, g, n_ in zip(b2.iloc[k].itertuples(), g2[k], n2[k])]
    return {"bills": bills_, "n_open": len(o), "m": m2[k].tolist(), "v": v2[k].tolist(), "gap": gap2[k].tolist(), "p_full": p2[k].tolist(), "is_long": long2[k].tolist(), "cash": cash, "inflow": inflow, "accepted": acc, **({} if urgent is None else {"urgent": urgent[k].tolist()})}
check["underwrite"] = fixture(range(40), range(40,60), 9000., 90.)
# The same bills with some marked urgent. We look for a pool where this changes who is promised, and where an urgent bill does not fit while others still go ahead
flags = (b2.kind.values < 2) & (np.random.default_rng(25).random(len(b2)) < URGENT); flags[40:] = False
def tells(f, g): a = f["accepted"]; w_ = [i for i in range(40) if flags[i] and i not in a]; return set(a) != set(g["accepted"]) and len(w_) > 0 and flags[a].any() and not flags[a].all()
def both(cash): return [fixture(range(40), range(40,60), float(cash), 90., urgent=u_) for u_ in (flags, None)]
check["underwrite_urgent"] = next((f for f, g in map(both, range(1000,9001,250)) if f["accepted"] and tells(f, g)), both(5000)[0])
f = check["underwrite_urgent"]; print(f"urgent first, RM {f['cash']:.0f} in hand: promises {int(flags[f['accepted']].sum())} of {int(flags.sum())} urgent bills and {len(f['accepted'])-int(flags[f['accepted']].sum())} others")
small_try = [(range(at,at+8), range(at+8,at+9), float(cash), 10.) for at in range(0,50,2) for cash in range(50,1500,25)]       # 8 waiting, 1 promised
small, plain = next(((f, g) for f, g in ((fixture(*x), fixture(*x, 1e6)) for x in small_try) if 1 < len(f["accepted"]) > len(g["accepted"])), (fixture(*small_try[0]),)*2)
check["underwrite_small"] = small; print(f"small pool, RM {small['cash']:.0f} in hand: promises {len(small['accepted'])} of 8 waiting bills, and {len(plain['accepted'])} without the ceiling")
# Nothing promised yet: with RM 0.10 less than the pool needs for one more bill, a ladder that rounds to whole ringgit would promise it anyway
cash_ = np.arange(200, 900, .1).round(2).tolist(); none = [fixture(range(30,40), [], c, 30.) for c in cash_]
def one_more(i): new_ = [k for k in none[i]["accepted"] if k not in none[i-1]["accepted"]]; return len(new_) == 1 and len(none[i]["accepted"]) > len(none[i-1]["accepted"]) > 3 and len(fixture([30+new_[0]], [], cash_[i-1], 30.)["accepted"]) == 1      # it would fit alone, so the sum of the others decides
turn_ = next((i for i in reversed(range(1, len(none))) if one_more(i)), 1); check["underwrite_none"] = none[turn_-1]
print(f"nothing promised, RM {none[turn_-1]['cash']}: promises {len(none[turn_-1]['accepted'])}; with RM {none[turn_]['cash']}: {len(none[turn_]['accepted'])}")
# The first part: the same bills with more urgent ticks, and some of them hold a part promise already (then it is in the ladder too). One morning where such a bill gets the whole promise, and one where it keeps its part
tick1 = (b2.kind.values < 2) & (np.random.default_rng(26).random(len(b2)) < .8); tick1[40:] = False; gap1 = np.where(tick1, np.maximum(0, np.minimum(FIRST_RM, b2.total.values)-g2.sum(1)), 0.)
def first_forecast(b, g, n, gap1): m, v, _ = forecast(crowd, crowd_row(b, g.sum(1), n.sum(1), g.sum(1), 2, np.zeros(len(b))), gap1); return m, v
PARTS_ = tick1, gap1, *first_forecast(b2, g2, n2, gap1)
def first_fixture(cash, had, n_open=40, inflow=90., morning=None, parts_=None, left_in=None):
    """The same morning as `fixture`, with first parts. had: the bills whose part was promised before. left_in: only a check. The part of this bill is not taken out before the whole bill is tried."""
    b2, g2, n2, gap2, m2, v2, p2, left2, long2 = morning or MORNING; tick1, gap1, p1, q1 = parts_ or PARTS_
    f, o, p, h = fixture(range(n_open), range(n_open,len(b2)), cash, inflow, urgent=tick1, morning=morning), np.arange(n_open), np.arange(n_open,len(b2)), np.where(had & (gap1 > 0))[0]; ladder_ = [np.concatenate([x[p], y[h]]) for x, y in ((m2,p1), (v2,q1), (gap2,gap1), (left2,left2))]
    v_ = v2 if left_in is None else v2+q1*(np.arange(len(b2)) == left_in)      # for the check it is enough to leave the variance in
    acc, parts = underwrite(m2[o], v_[o], gap2[o], 1-p2[o], long2[o], left2[o], *ladder_, cash, inflow, 99, Z, .15, .5, LAM, tick1[o], part=(p1[o], q1[o], gap1[o], had[o], FIRST_TRIED == "at once")); M, V, C, fund = ladder(*ladder_, cash, inflow, 99)
    f["safe_before"] = bool((need(M, V, C, Z, .15) <= fund+1e-9).all())
    return {**f, "accepted_without_parts": f["accepted"], "accepted": acc, "parts": parts, "held": had[o].tolist(), "part_rm": FIRST_RM, "part_gap": gap1[o].tolist(), "part_m": p1[o].tolist(), "part_v": q1[o].tolist()}
def shows(f, whole): a, h = set(f["accepted"]), {i for i in range(40) if f["held"][i] and f["part_gap"][i] > 0}; return len(f["parts"]) >= 3 and any(tick1[i] for i in a) and any(not tick1[i] for i in a) and len(h) >= 2 and len(h & a if whole else h-a) >= 1 and (whole or a != set(f["accepted_without_parts"]))
tries_ = [first_fixture(float(cash), tick1 & (np.random.default_rng((26,k)).random(len(b2)) < .4)) for cash in range(500,9001,250) for k in range(6)]; check["first_part"] = [next((f for f in tries_ if shows(f, w_)), tries_[0]) for w_ in (True, False)]
# A third morning, with little cash: 16 open bills and 2 promised ones. Every open bill with less than RM 60 of gifts is marked, whatever its kind, and one of them is for only RM 70, less than the first part. We look for a pool that must refuse a first part, and that can promise a whole bill only because its own part is taken out first
k3 = [1,4,5,6,7,8,10,14,15,17,21,27,28,31,32,39, 41,42]; b3, g3, n3, gap3, *_ = day3 = tuple(x.iloc[k3] if x is b2 else x[k3] for x in MORNING); tick3 = (g3.sum(1) < 60) & (np.arange(18) < 16)
part3 = np.where(tick3, np.maximum(0, np.minimum(FIRST_RM, b3.total.values)-g3.sum(1)), 0.); part3 = tick3, part3, *first_forecast(b3, g3, n3, part3)
def refused(f): return [i for i in range(f["n_open"]) if f["urgent"][i] and not f["held"][i] and f["part_gap"][i] > 0 and i not in f["accepted"]+f["parts"]]
def tight(cash, k):
    had = tick3 & (np.random.default_rng((27,k)).random(18) < .4); play3 = lambda **x: first_fixture(float(cash), had, 16, 10., day3, part3, **x); f = play3(); small_ = [i for i in range(16) if tick3[i] and b3.total.values[i] < FIRST_RM and i in f["parts"]+refused(f)]
    if not (f["safe_before"] and f["parts"] and refused(f) and small_): return None
    freed = [i for i in f["accepted"] if had[i] and part3[1][i] > 0 and b3.total.values[i] > FIRST_RM]; return f if freed and all(i not in play3(left_in=i)["accepted"] for i in freed) else None
check["first_part"].append(next((f for f in (tight(cash, k) for cash in range(100,900,5) for k in range(60)) if f), first_fixture(550., tick3 & False, 16, 10., day3, part3)))
for f in check["first_part"]: u, a, h = f["urgent"], set(f["accepted"]), {i for i in range(f["n_open"]) if f["held"][i] and f["part_gap"][i] > 0}; f.pop("safe_before"); print(f"first part, RM {f['cash']:.0f} in hand, {sum(u)} urgent bills, {len(h)} of them with a part from before: {sum(bool(u[i]) for i in a)} urgent bills and {sum(not u[i] for i in a)} others promised whole, {len(f['parts'])} new parts, {len(refused(f))} parts refused; of the {len(h)}, {len(h & a)} now whole and {len(h-a)} keep the part")
big_ = [dict(total=float(rm), raised=0., gifts=0, last3=0., elapsed=0, days_left=21, followers=180, photos=4, is_cat=0, age=12., kind="surgery") for rm in (900,3000,19000,1e9)]; out_ = []
for x in big_: row1[0,CROWD_F.index("total")] = x["total"]; out_.append([float(v[0]) for v in forecast(crowd, row1, np.array([x["total"]]))])
check["big_bills"] = {"bills": big_, "m": [x[0] for x in out_], "v": [x[1] for x in out_], "p_full": [x[2] for x in out_], "capped": [x["total"] > CROWD_MOST for x in big_]}
# Drawings: raw points, what tidy() makes of them, the ten numbers, and whether the four limits hold the mark
pick_ = [Dt[i] for k in WHO+FAKE+[COPY] for i in [i for i in np.where(lt == k)[0] if Dt[i]][:3 if k in ("usual","slow or shaky") else 2]]; r = np.random.default_rng(77)
fast = [drawing("one quick stroke", r, None, hz) for hz in (240,500,1000)]
odd = [([], 900, 1), ([[[200.,200.,0]]], 900, 1), ([[[200.,200.,0],[210.,200.,16]]], 900, 1), ([[[200.,200.,0],[210.,200.,0],[220.,210.,0]]], 40, 2), ([[[50.,50.,0]],[[300.,300.,400]]], 1200, 1), ([[[10.,10.,0],[20.,10.,16],[30.,10.,32],[40.,10.,48]]], 700, 3), ([[[5.05,5.05,3.5],[5.36,5.05,5],[9.2,5.05,11.4],[9.3,5.05,12.5],[14,5,21.49],[15,5,24]],[[80,80,30],[80,81,35]]], 700, 1)]
raw = [([[[round(float(v), 3) for v in p] for p in q] for q in s_], int(a), int(b)) for s_, a, b in pick_+fast+odd]; done = [tidy(d[0]) for d in raw]; feats = np.array([hand_features(p, *d[1:]) for p, d in zip(done, raw)], float); held = breaks(feats, RULE).any(1)
check["hand"] = {"format": "raw: one list per stroke of [x, y, t in ms]; points: the same after tidy()", "features": HAND_F, "drawings": [{"raw": d[0], "points": p, "start_ms": d[1], "same_net": d[2], "x": f.tolist(), "y": float(h)} for d, p, f, h in zip(raw, done, feats, held)]}
print("hand fixture:", len(raw), "drawings,", int(held.sum()), "held")
models.update({"price": {"items": PRICE, "zcut": ZCUT}, "care_days": CARE_DAYS, "food_rm": FOOD_RM, "crowd_most": CROWD_MOST, "guard_limits": RULE, "pool": {"z": Z, "lam": LAM, "inflow_share": .8, "shock": .15, "long_w": .5, "long_cut": .4, "cap": True, "gift_rule": GIFT_RULE,
               "gifts": GIFTS.tolist(), "grid": GRID.round(2).tolist(), "first_part_rm": FIRST_RM, "first_part_tried": FIRST_TRIED}, "source": SOURCE})
json.dump(models, open(f"{OUT}/models.json","w"), separators=(",",":")); json.dump(check, open(f"{OUT}/parity.json","w"))
METRICS["models_kb"] = round(os.path.getsize(f"{OUT}/models.json")/1024); METRICS["runtime_s"] = round(time.time()-T0)
clean = lambda x: {k: clean(v) for k, v in x.items()} if isinstance(x, dict) else [clean(v) for v in x] if isinstance(x, list) else None if isinstance(x, float) and x != x else x
json.dump(clean(METRICS), open(f"{OUT}/metrics.json","w"), indent=1, allow_nan=False); print(METRICS["models_kb"], "KB of models; notebook ran in", METRICS["runtime_s"], "s")

# %% [markdown]
# ## 10. What this does not show
# - Models 2 to 5 learned from logs we made up. Real donors and real hands will differ. The first real job is to log bills, gifts and marks for two to three months and rerun this notebook on them.
# - The pool result depends on the size of the pool compared with the bills. A tiny pool can promise very little, whatever the model. One setting was safe at the four sizes we tried, but at 1,200 bills it was no longer the best.
# - The risk of a broken promise is measured in markets that follow our own simulator. Real giving can fall in ways we did not simulate.
# - Putting urgent bills first does not create money. In our pilot markets more than half of them still had no yes for the whole bill after two weeks. Within 2 days almost all of them have a safe first RM 100. That is a promise for the due date, not money today, and it does not pay for an operation. More than half of the bills with such a part promise were never paid in full. And this rule costs some saved bills. In our main test all of them were bills of the other animals.
# - No clinic has told us that it would start with RM 100, or what it does when the rest never comes.
# - The clinic terms were tested with guesses for deaths and growing bills. No clinic has seen the terms, and the app does not pay a deposit yet.
# - The money table is guesses multiplied. Of the guesses about people, only the 1.6% who give has a source. The price of a message comes from third-party pages.
# - The gift test assumes that the crowd gives the same on top of the extra gifts. Real people might give less, or more, to a bill that just moved.
# - A fall in giving can still break promises (see the stress table). In real use the pool must stop promising when gifts run below forecast.
# - The hand check was never tried on a real finger. The first real recordings may move every limit.
# - The care model ranks and prices. It must not be used to decide which animal is worth saving; that is why long waits move an animal up the queue, never down.
