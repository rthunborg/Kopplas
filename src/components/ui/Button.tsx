import type { ComponentProps } from "react";

const sizes = {
  sm: "min-h-control-sm px-ds-5 text-ds-12",
  md: "min-h-control-md px-ds-6 text-ds-13",
  lg: "min-h-control-lg px-ds-7 text-ds-15",
} as const;

const variants = {
  primary: "border-transparent bg-ink text-inverse-text enabled:hover:bg-n-800",
  secondary: "border-border-strong bg-card text-text-primary enabled:hover:bg-hover",
  ghost: "border-transparent bg-transparent text-text-primary enabled:hover:bg-hover",
  danger: "border-border-default bg-transparent text-risk-text enabled:hover:bg-risk-surface",
} as const;

type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  fullWidth?: boolean;
  loading?: boolean;
};

export function Button({
  variant = "secondary",
  size = "md",
  fullWidth = false,
  loading = false,
  type = "button",
  disabled,
  className,
  "aria-busy": busy,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || busy}
      className={[
        "inline-flex max-w-full items-center justify-center gap-ds-3 rounded-control border text-center font-sans font-medium tracking-[0.01em]",
        "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        "disabled:cursor-not-allowed disabled:border-border-subtle disabled:bg-inset disabled:text-text-disabled",
        fullWidth ? "w-full" : "w-fit",
        sizes[size],
        variants[variant],
        className,
      ].filter(Boolean).join(" ")}
    />
  );
}
