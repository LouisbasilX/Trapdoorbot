'use strict';
importScripts('./core.js');
const {TrapdoorGame}=requireTrap('./trapdoorRules');
const load=import('./puzzle-model.mjs');
self.onmessage=async event=>{
  try{
    const {validatePuzzle}=await load;
    const proof=validatePuzzle(TrapdoorGame,event.data);
    self.postMessage({ok:true,proof});
  }catch(error){self.postMessage({ok:false,error:String(error.message||'Puzzle could not be verified.')});}
};
