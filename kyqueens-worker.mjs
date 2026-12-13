import {boardSignature,generateValidated,hash,random} from './kyqueens-model.mjs';
import {rating,targetRange} from './kyqueens-campaign.mjs';
self.onmessage = ({data})=>{
  const {n,tier,seed,previous}=data;
  const rng=random(hash(seed));
  const [lo,hi]=targetRange(tier);
  for(let pass=0;pass<3;pass++){
    const result=generateValidated(n,rng,{minWeight:lo,maxWeight:hi,attempts:n>=9?1400:700});
    if(!result)continue;
    if(previous&&boardSignature(result.regions,n)===previous)continue;
    const {regions,solution,weight,rank}=result;
    self.postMessage({n,regions,solution,weight,rank,difficulty:rating(n,weight,rank)});
    return;
  }
  self.postMessage(null);
};
