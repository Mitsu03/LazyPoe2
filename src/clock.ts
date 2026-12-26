// The time, for a text that counts seconds. It only refreshes what is shown: nothing is ever sent
// from here.
import { onUnmounted, ref, type Ref } from "vue";

/** The current time, read again every `period` ms while the component is there (or until `done`). */
export function useClock(period: number, done: (now: number) => boolean = () => false): Ref<number> {
  const now = ref(Date.now());
  const timer = setInterval(() => {
    now.value = Date.now();
    if (done(now.value)) clearInterval(timer);
  }, period);
  onUnmounted(() => clearInterval(timer));
  return now;
}
