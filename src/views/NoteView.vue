<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { noteRefresh } from "../note-refresh";
import { t } from "../i18n";
import type { NoteDetails } from "../note-details";
import { priorityIcons } from "../note-details";
const note = ref<{text:string;details:NoteDetails;unlocked:boolean}>();
let stop:(()=>void)|undefined;
onMounted(()=>{document.documentElement.style.background='transparent';stop=noteRefresh(()=>invoke<typeof note.value>("read_note"),value=>{note.value=value;});});
onUnmounted(()=>stop?.());
let drag:{x:number;y:number;left:number;top:number}|undefined;
function down(e:PointerEvent){if(!note.value?.unlocked || e.button!==0)return;drag={x:e.screenX,y:e.screenY,left:note.value.details.appearance.x,top:note.value.details.appearance.y};(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);}
async function up(e:PointerEvent){const start=drag;drag=undefined;if(!start || !note.value?.unlocked)return;await invoke("move_note",{x:start.left+e.screenX-start.x,y:start.top+e.screenY-start.y}).catch(()=>{});}
</script>
<template>
 <section v-if="note" :class="{editable:note.unlocked}" @pointerdown="down" @pointerup="up" @pointercancel="drag=undefined" :style="{fontFamily:note.details.appearance.font,fontSize:note.details.appearance.size+'px',color:note.details.appearance.color,background:`rgba(20,17,14,${note.details.appearance.background})`}">
  <small v-if="note.unlocked">{{t("Drag to move · Edit in Notepad")}}</small>
  <div v-if="note.details.mode==='text'" class="text">{{note.text}}</div>
  <ul v-else><li v-for="(line,i) in note.details.lines" :key="i"><span>{{note.details.mode==='tasks' ? (line.checked?'☑':'☐'):'•'}}</span><span role="img" :aria-label="t(line.priority==='low'?'Low':line.priority==='normal'?'Normal':'High')" v-if="line.priority!=='none'">{{priorityIcons[line.priority]}}</span><span :class="{done:note.details.mode==='tasks'&&line.checked}">{{line.text}}</span></li></ul>
 </section>
</template>
<style scoped>
section{box-sizing:border-box;min-height:100vh;padding:12px;white-space:pre-wrap;overflow-wrap:anywhere;user-select:none;pointer-events:none;}section.editable{pointer-events:auto;cursor:move;outline:1px solid #d8b36a;outline-offset:-1px;}small{display:block;font:12px sans-serif;color:#d8b36a;margin-bottom:8px;}ul{list-style:none;margin:0;padding:0;}li{display:flex;gap:.4em;align-items:baseline;}.done{text-decoration:line-through;}.text{white-space:pre-wrap;}
</style>
