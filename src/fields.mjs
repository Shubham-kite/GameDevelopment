export const REGROW_MS=120000;

export function createFieldTimers(count,duration=REGROW_MS){
  let readyAt=Array(count).fill(0);
  return {
    reset(){readyAt=Array(count).fill(0)},
    ripe(i,now=Date.now()){return now>=readyAt[i]},
    harvest(i,now=Date.now()){
      if(i<0||i>=count||!this.ripe(i,now))return false;
      readyAt[i]=now+duration;
      return true;
    },
    growth(i,now=Date.now()){
      return this.ripe(i,now)?1:Math.max(.12,1-(readyAt[i]-now)/duration);
    },
    status(now=Date.now()){
      const waiting=readyAt.filter(t=>t>now);
      return {ready:count-waiting.length,next:waiting.length?Math.min(...waiting):null};
    }
  };
}
