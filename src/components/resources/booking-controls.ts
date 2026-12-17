// Claude Design v1 Field, Select and Button. Keep the larger hit area on touch screens.
const size = "min-h-control-lg sm:pointer-fine:min-h-control-md";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const disabled = "disabled:cursor-not-allowed disabled:border-n-100 disabled:bg-inset";
const button = `${size} ${focus} ${disabled} inline-flex min-w-11 cursor-pointer items-center disabled:text-n-300 sm:pointer-fine:min-w-control-md justify-center gap-1.5 rounded-[999px] border px-4 py-1 text-ds-13 font-medium tracking-[0.01em] transition-colors`;

export const primaryAction = `${button} border-transparent bg-ink text-white enabled:hover:bg-n-800 enabled:active:bg-n-900`;
export const secondaryAction = `${button} border-n-300 bg-white text-ink enabled:hover:bg-hover`;
export const ghostAction = `${button} border-transparent text-ink enabled:hover:bg-hover`;
// Position the Select chevron within the last control row. Let forced colors use the native arrow.
const selectArrow = "has-[>select]:after:pointer-events-none has-[>select]:after:absolute has-[>select]:after:right-[13px] has-[>select]:after:bottom-5 has-[>select]:after:size-2 has-[>select]:after:rotate-45 has-[>select]:after:border-r-[1.5px] has-[>select]:after:border-b-[1.5px] has-[>select]:after:border-n-400 sm:pointer-fine:has-[>select]:after:bottom-[15px] forced-colors:after:hidden";
export const bookingLabel = `relative grid min-w-0 gap-1.5 text-ds-13 font-medium tracking-[0.01em] text-ink ${selectArrow}`;
export const bookingField = `${size} ${disabled} w-full min-w-0 max-w-full disabled:text-n-600 [&:is(select)]:appearance-none [&:is(select)]:pr-8 forced-colors:[&:is(select)]:appearance-auto rounded-[999px] border border-n-150 bg-n-050 px-3 text-ds-13 font-normal tracking-normal text-ink focus:border-ink focus:ring-1 focus:ring-ink focus:outline-hidden forced-colors:focus:outline-auto [&:is(textarea)]:rounded-xl [&:is(textarea)]:py-2`;
export const bookingChoice = `${size} flex items-center gap-2 text-ds-13 font-normal accent-ink [&_input:focus-visible]:outline-2 [&_input:focus-visible]:outline-offset-2 [&_input:focus-visible]:outline-ink`;
