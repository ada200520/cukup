"""Side test: do breed, state, colour or a name help the care model? Same rescuer split as the notebook.
Usage: python care_extra_features.py path/to/train.csv   (about a minute)"""
import sys, re, numpy as np, pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.model_selection import GroupKFold
from sklearn.metrics import roc_auc_score, log_loss, cohen_kappa_score
from joblib import Parallel, delayed
d=pd.read_csv(sys.argv[1]); d.Description=d.Description.fillna('').astype(str); y=d.AdoptionSpeed.values; g=d.RescuerID.values; K=5
cat=(d.Type==2).astype(int); mixed=np.where(cat==1,d.Breed1.isin([264,265,266]),d.Breed1==307).astype(int)
B=pd.DataFrame(dict(is_cat=cat,age=d.Age,mixed=mixed,b2=(d.Breed2>0)*1,gender=d.Gender,nc=1+(d.Color2>0)*1+(d.Color3>0)*1,size=d.MaturitySize,fur=d.FurLength,vac=d.Vaccinated,dew=d.Dewormed,ste=d.Sterilized,health=d.Health,q=d.Quantity,fee=d.Fee,photos=d.PhotoAmt,video=(d.VideoAmt>0)*1,words=d.Description.str.split().str.len(),listings=d.groupby('RescuerID').RescuerID.transform('size'))).astype(float)
extra={'color1':d.Color1,'state':d.State,'named':(~d.Name.isna()&~d.Name.astype(str).str.lower().str.contains('no name|noname|unnamed')).astype(int)}
def te(col,tr,te_,m=20):
    # smoothed mean speed of the breed, learned from training rows only
    base=y[tr].mean(); t=pd.DataFrame({'c':col[tr],'y':y[tr]}).groupby('c').y.agg(['sum','size']); r=(t['sum']+m*base)/(t['size']+m); return pd.Series(col[te_]).map(r).fillna(base).values
folds=list(GroupKFold(5).split(B,y,g)); key=(d.Type*1000+d.Breed1).values
def mk(n=70,lr=.06,l=12,ms=40): return HistGradientBoostingClassifier(max_iter=n,learning_rate=lr,max_leaf_nodes=l,min_samples_leaf=ms,l2_regularization=5,random_state=7)
def rps(P): return np.mean(np.sum((np.cumsum(P,1)[:,:-1]-(y[:,None]<=np.arange(4)))**2,1))
def qwk(P): e=P@np.arange(5); c=np.quantile(e,np.cumsum(np.bincount(y)/len(y))[:-1]); return cohen_kappa_score(y,np.searchsorted(c,e),weights='quadratic')
def run(name,cols,breed,kw):
    P=np.zeros((len(y),5))
    for tr,t in folds:
        X=B.copy()
        for c in cols: X[c]=extra[c].values
        A,C=X.values[tr],X.values[t]
        if breed:
            inner=np.zeros(len(tr)); 
            for a,b in GroupKFold(4).split(tr,y[tr],g[tr]): inner[b]=te(key,tr[a],tr[b])
            A=np.c_[A,inner]; C=np.c_[C,te(key,tr,t)]
        P[t]=mk(**kw).fit(A,y[tr]).predict_proba(C)
    return dict(name=name,QWK=qwk(P),RPS=rps(P),LL=log_loss(y,P),AUC=roc_auc_score(y==4,P[:,4]))
big=dict(n=220,lr=.04,l=16,ms=30)
jobs=[('now',[],0,{}),('now, more trees',[],0,big),('+breed',[],1,{}),('+state',['state'],0,{}),('+color1',['color1'],0,{}),('+named',['named'],0,{}),('+breed+state',['state'],1,{}),('+breed+state+named+color, more trees',['state','named','color1'],1,big),('+breed+state 140',['state'],1,dict(n=140))]
print(pd.DataFrame(Parallel(n_jobs=3)(delayed(run)(*j) for j in jobs)).round(4).to_string())
