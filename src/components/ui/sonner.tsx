"use client"

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="bottom-center"
      duration={3000}
      visibleToasts={2}
      offset={{ bottom:'max(28px, calc(env(safe-area-inset-bottom) + 20px))' }}
      mobileOffset={{ bottom:'calc(84px + env(safe-area-inset-bottom))', left:16, right:16 }}
      toastOptions={{classNames:{toast:'app-toast',title:'app-toast-title'}}}
      icons={{
        success: <CircleCheckIcon className="size-5 text-[#85b6ff]" />,
        info: <InfoIcon className="size-5" />,
        warning: <TriangleAlertIcon className="size-5" />,
        error: <OctagonXIcon className="size-5 text-[#ff949e]" />,
        loading: <Loader2Icon className="size-5 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--notice-surface)",
          "--normal-text": "#fff",
          "--normal-border": "transparent",
          "--border-radius": "18px",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
