"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  

  return (
    <Sonner
      theme="light"
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-5" />
        ),
        info: (
          <InfoIcon className="size-5" />
        ),
        warning: (
          <TriangleAlertIcon className="size-5" />
        ),
        error: (
          <OctagonXIcon className="size-5" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        // Large toasts in the four status colours: saved, failed, take note, information.
        classNames: {
          toast: "cn-toast !min-h-14 !text-sm !font-medium !shadow-lg",
          success: "!border-success !bg-success-bg !text-success",
          error: "!border-destructive !bg-danger-bg !text-danger",
          warning: "!border-warning !bg-warning-bg !text-warning",
          info: "!border-info !bg-info-bg !text-info",
          description: "!text-foreground/80 !font-normal",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
