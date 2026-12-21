<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { noteRefresh } from "../note-refresh";
import { dragStep, type NoteDrag } from "../note-drag";
import { t } from "../i18n";
import type { NoteDetails } from "../note-details";
import { priorityIcons, screenTitle } from "../note-details";
const note = ref<{text:string;details:NoteDetails;unlocked:boolean}>();
let stop:(()=>void)|undefined;
onMounted(()=>{document.documentElement.style.background='transparent';stop=noteRefresh(()=>invoke<typeof note.value>("read_note"),value=>{note.value=value;});});
onUnmounted(()=>stop?.());
// The window follows the pointer while dragging (one native move per frame, nothing saved), then
// the dropped place is saved once. The window is never rebuilt for a move, and a click without
// movement sends nothing at all.
let drag:NoteDrag|undefined;
let frame=0;
function moveTo(e:PointerEvent, done:boolean){
 if(!drag)return;
 const step=dragStep(drag,e.screenX,e.screenY,window.devicePixelRatio);
 if(!step)return;
 return invoke("move_note",{...step,done}).catch(()=>{});
}
function down(e:PointerEvent){if(!note.value?.unlocked || e.button!==0)return;drag={x:e.screenX,y:e.screenY,left:note.value.details.appearance.x,top:note.value.details.appearance.y};(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);}
let latest:PointerEvent|undefined;
function move(e:PointerEvent){if(!drag)return;latest=e;if(frame)return;frame=requestAnimationFrame(()=>{frame=0;if(latest)void moveTo(latest,false);});}
// The × takes this note off the screen only (shown again from Notepad); its own pointer events
// stop here so pressing it never starts a drag.
// Double-click on an unlocked note opens it in Notepad; a press that became a drag never counts.
let dragged=false;
function openInNotepad(){if(note.value?.unlocked && !dragged)void invoke("edit_note").catch(()=>{});}
function close(){if(note.value?.unlocked)void invoke("hide_note").catch(()=>{});}
async function up(e:PointerEvent){cancelAnimationFrame(frame);frame=0;const done=moveTo(e,true);dragged=drag?.moved===true;drag=undefined;await done;}
</script>
<template>
 <section v-if="note" :class="{editable:note.unlocked}" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @dblclick="openInNotepad" :style="{fontFamily:note.details.appearance.font,fontSize:note.details.appearance.size+'px',color:note.details.appearance.color,background:`rgba(20,17,14,${note.details.appearance.background})`}">
  <button v-if="note.unlocked" type="button" class="close" :title="t('Hide from screen (stays in Notepad)')" :aria-label="t('Hide from screen (stays in Notepad)')" @pointerdown.stop @pointerup.stop @click.stop="close" @dblclick.stop>×</button>
  <small v-if="note.unlocked">{{t("Drag to move · Edit in Notepad")}}</small>
  <header v-if="screenTitle(note.details)">{{screenTitle(note.details)}}</header>
  <div v-if="note.details.mode==='text'" class="text">{{note.text}}</div>
  <ul v-else><li v-for="(line,i) in note.details.lines" :key="i"><span>{{note.details.mode==='tasks' ? (line.checked?'☑':'☐'):'•'}}</span><span role="img" :aria-label="t(line.priority==='low'?'Low':line.priority==='normal'?'Normal':'High')" v-if="line.priority!=='none'">{{priorityIcons[line.priority]}}</span><span :class="{done:note.details.mode==='tasks'&&line.checked}">{{line.text}}</span></li></ul>
 </section>
</template>
<style scoped>
section{position:relative;box-sizing:border-box;min-height:100vh;padding:12px;white-space:pre-wrap;overflow-wrap:anywhere;user-select:none;pointer-events:none;}section.editable{pointer-events:auto;cursor:move;outline:1px solid #d8b36a;outline-offset:-1px;}small{display:block;font:12px sans-serif;color:#d8b36a;margin-bottom:8px;}ul{list-style:none;margin:0;padding:0;}li{display:flex;gap:.4em;align-items:baseline;}.done{text-decoration:line-through;}.text{white-space:pre-wrap;}.close{position:absolute;top:4px;right:4px;width:22px;height:22px;padding:0;display:flex;align-items:center;justify-content:center;font:16px/1 sans-serif;color:#e8e2d0;background:#3a342a;border:1px solid #6b604c;border-radius:3px;cursor:pointer;}.close:hover{border-color:#d8b36a;color:#d8b36a;}.close:focus-visible{outline:2px solid #d8b36a;outline-offset:1px;}section.editable small{padding-right:26px;}header{font-weight:700;font-size:1.1em;white-space:normal;padding-bottom:.25em;margin-bottom:.4em;border-bottom:1px solid currentColor;}
</style>
