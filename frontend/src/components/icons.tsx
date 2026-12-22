// 必要提示：本文件由 design.md/tools/iconmcp.mjs 生成，别手改；加图标改同目录的 icons.map.json 再跑生成脚本
import type { ReactNode, SVGAttributes } from "react"
import type { IconComponent, IconComponentProps, IconName } from "@/lib/icon-context"

export type { IconComponent }

export type IconProps = IconComponentProps & Omit<SVGAttributes<SVGSVGElement>, "width" | "height" | "strokeWidth">

function icon(shapes: ReactNode) {
  return function Icon({ size = 16, strokeWidth = 1.5, className, ...props }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden={props["aria-label"] ? undefined : true}
        {...props}
      >
        {shapes}
      </svg>
    )
  }
}

export const AlertCircle = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <line x1="12" y1="7.875" x2="12" y2="13.125" />
    <circle cx="12" cy="16.725" r="1.237" fill="currentColor" stroke="none" />
  </>
)

export const ArrowDown = icon(
  <>
    <g transform="rotate(90 12 12)">
    <line x1="4.125" y1="12" x2="19.875" y2="12" />
    <path d="M 12.75 4.875 L 19.875 12 L 12.75 19.125" />
    </g>
  </>
)

export const ArrowLeft = icon(
  <>
    <g transform="rotate(180 12 12)">
    <line x1="4.125" y1="12" x2="19.875" y2="12" />
    <path d="M 12.75 4.875 L 19.875 12 L 12.75 19.125" />
    </g>
  </>
)

export const ArrowRight = icon(
  <>
    <line x1="4.125" y1="12" x2="19.875" y2="12" />
    <path d="M 12.75 4.875 L 19.875 12 L 12.75 19.125" />
  </>
)

export const ArrowUp = icon(
  <>
    <g transform="rotate(-90 12 12)">
    <line x1="4.125" y1="12" x2="19.875" y2="12" />
    <path d="M 12.75 4.875 L 19.875 12 L 12.75 19.125" />
    </g>
  </>
)

export const Bell = icon(
  <>
    <path d="M 5.625 16.125 V 9.75 A 6.375 6.375 0 0 1 18.375 9.75 V 16.125 L 19.875 17.625 H 4.125 Z" />
    <line x1="9.75" y1="20.625" x2="14.25" y2="20.625" />
  </>
)

export const Brain = icon(
  <>
    <path d="M 12 5.25 A 3.375 3.375 0 0 0 6 6.375 A 3.75 3.75 0 0 0 4.125 12.75 A 3.75 3.75 0 0 0 7.5 19.125 A 3 3 0 0 0 12 19.5" />
    <path d="M 12 5.25 A 3.375 3.375 0 0 1 18 6.375 A 3.75 3.75 0 0 1 19.875 12.75 A 3.75 3.75 0 0 1 16.5 19.125 A 3 3 0 0 1 12 19.5" />
    <line x1="12" y1="5.25" x2="12" y2="19.5" />
  </>
)

export const Brush = icon(
  <>
    <path d="M 10.875 11.25 L 17.25 4.875 A 2.387 2.387 0 0 1 20.625 8.25 L 14.25 14.625" />
    <path d="M 2.625 21 C 4.5 19.875 3.75 19.125 4.125 17.625 C 4.5 15.75 6 14.625 7.875 14.625 A 3.375 3.375 0 0 1 11.25 18 C 11.25 19.875 9.75 21 7.875 21 Z" />
  </>
)

export const Bullet = icon(
  <>
    <circle cx="12" cy="12" r="6" />
    <circle cx="12" cy="12" r="1.237" fill="currentColor" stroke="none" />
  </>
)

export const Calendar = icon(
  <>
    <rect x="3.375" y="4.875" width="17.25" height="15.75" rx="3" />
    <line x1="8.25" y1="2.625" x2="8.25" y2="6.75" />
    <line x1="15.75" y1="2.625" x2="15.75" y2="6.75" />
    <line x1="3.375" y1="10.5" x2="20.625" y2="10.5" />
  </>
)

export const Check = icon(<path d="M 4.125 12.75 L 9.375 18 L 19.875 6.75" />)

export const ChevronDown = icon(
  <>
    <g transform="rotate(90 12 12)">
    <path d="M 8.813 5.625 L 15.188 12 L 8.813 18.375" />
    </g>
  </>
)

export const ChevronLeft = icon(
  <>
    <g transform="rotate(180 12 12)">
    <path d="M 8.813 5.625 L 15.188 12 L 8.813 18.375" />
    </g>
  </>
)

export const ChevronRight = icon(<path d="M 8.813 5.625 L 15.188 12 L 8.813 18.375" />)

export const ChevronsUpDown = icon(
  <>
    <path d="M 7.125 9 L 12 4.125 L 16.875 9" />
    <path d="M 7.125 15 L 12 19.875 L 16.875 15" />
  </>
)

export const ChevronUp = icon(
  <>
    <g transform="rotate(-90 12 12)">
    <path d="M 8.813 5.625 L 15.188 12 L 8.813 18.375" />
    </g>
  </>
)

export const Circle = icon(<circle cx="12" cy="12" r="9" />)

export const CircleCheck = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M 7.875 12.375 L 10.875 15.375 L 16.125 9.375" />
  </>
)

export const Clock = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M 12 7.125 L 12 12 L 15.75 14.25" />
  </>
)

export const Close = icon(
  <>
    <line x1="5.625" y1="5.625" x2="18.375" y2="18.375" />
    <line x1="18.375" y1="5.625" x2="5.625" y2="18.375" />
  </>
)

export const Copy = icon(
  <>
    <rect x="7.875" y="7.875" width="12.75" height="12.75" rx="3" />
    <path d="M 5.25 16.125 L 4.313 16.125 C 3.795 16.125 3.375 15.705 3.375 15.188 L 3.375 6.375 C 3.375 4.718 4.718 3.375 6.375 3.375 L 15.188 3.375 C 15.705 3.375 16.125 3.795 16.125 4.313 L 16.125 5.25" />
  </>
)

export const CornerDownLeft = icon(
  <>
    <g transform="rotate(180 12 12)">
    <path d="M 4.5 19.875 L 4.5 12.75 C 4.5 10.679 6.179 9 8.25 9 L 19.875 9" />
    <path d="M 15 13.875 L 19.875 9 L 15 4.125" />
    </g>
  </>
)

export const CornerDownRight = icon(
  <>
    <g transform="rotate(180 12 12)">
    <path d="M 19.5 19.875 L 19.5 12.75 C 19.5 10.679 17.822 9 15.75 9 L 4.125 9" />
    <path d="M 9 13.875 L 4.125 9 L 9 4.125" />
    </g>
  </>
)

export const ExternalLink = icon(
  <>
    <path d="M 10.5 4.125 L 7.125 4.125 C 5.468 4.125 4.125 5.468 4.125 7.125 L 4.125 16.875 C 4.125 18.533 5.468 19.875 7.125 19.875 L 16.875 19.875 C 18.533 19.875 19.875 18.533 19.875 16.875 L 19.875 13.5" />
    <line x1="11.25" y1="12.75" x2="19.875" y2="4.125" />
    <path d="M 13.875 4.125 L 19.875 4.125 L 19.875 10.125" />
  </>
)

export const File = icon(
  <>
    <path d="M 7.875 3 L 13.5 3 L 19.125 8.625 L 19.125 18 C 19.125 19.658 17.783 21 16.125 21 L 7.875 21 C 6.217 21 4.875 19.658 4.875 18 L 4.875 6 C 4.875 4.343 6.217 3 7.875 3 Z" />
    <path d="M 13.5 3 L 13.5 7.125 C 13.5 7.953 14.172 8.625 15 8.625 L 19.125 8.625" />
  </>
)

export const Filter = icon(<path d="M 6.519 4.5 L 17.481 4.5 C 18.743 4.5 19.44 5.963 18.647 6.943 L 14.585 11.962 C 14.369 12.23 14.25 12.563 14.25 12.906 L 14.25 17.073 C 14.25 18.188 13.077 18.914 12.08 18.414 L 10.58 17.664 C 10.071 17.411 9.75 16.892 9.75 16.323 L 9.75 12.906 C 9.75 12.563 9.632 12.23 9.416 11.962 L 5.354 6.943 C 4.56 5.963 5.258 4.5 6.519 4.5 Z" />)

export const Folder = icon(<path d="M 6.375 4.875 L 7.995 4.875 C 8.871 4.875 9.704 5.258 10.274 5.922 L 10.727 6.453 C 11.297 7.118 12.129 7.5 13.005 7.5 L 17.625 7.5 C 19.283 7.5 20.625 8.843 20.625 10.5 L 20.625 16.125 C 20.625 17.783 19.283 19.125 17.625 19.125 L 6.375 19.125 C 4.718 19.125 3.375 17.783 3.375 16.125 L 3.375 7.875 C 3.375 6.217 4.718 4.875 6.375 4.875 Z" />)

export const Globe = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <line x1="3" y1="12" x2="21" y2="12" />
    <ellipse cx="12" cy="12" rx="3.75" ry="9" />
  </>
)

export const GripVertical = icon(
  <>
    <circle cx="9" cy="5.625" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="15" cy="5.625" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="9" cy="12" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="9" cy="18.375" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="15" cy="18.375" r="1.237" fill="currentColor" stroke="none" />
  </>
)

export const Heart = icon(<path d="M 12 19.875 C 8.25 17.625 3 13.875 3 8.625 C 3 5.85 5.1 3.75 7.725 3.75 C 9.675 3.75 11.175 4.875 12 6.525 C 12.825 4.875 14.325 3.75 16.275 3.75 C 18.9 3.75 21 5.85 21 8.625 C 21 13.875 15.75 17.625 12 19.875 Z" />)

export const Home = icon(
  <>
    <path d="M 4.851 9.225 L 10.101 4.929 C 11.205 4.024 12.795 4.024 13.899 4.929 L 19.149 9.225 C 19.847 9.795 20.25 10.647 20.25 11.547 L 20.25 17.25 C 20.25 18.908 18.908 20.25 17.25 20.25 L 6.75 20.25 C 5.093 20.25 3.75 18.908 3.75 17.25 L 3.75 11.547 C 3.75 10.647 4.154 9.795 4.851 9.225 Z" />
    <path d="M 9.375 20.25 L 9.375 16.8 C 9.375 15.806 10.181 15 11.175 15 L 12.825 15 C 13.819 15 14.625 15.806 14.625 16.8 L 14.625 20.25" />
  </>
)

export const Image = icon(
  <>
    <rect x="3" y="4.125" width="18" height="15.75" rx="3" />
    <circle cx="8.438" cy="8.813" r="1.5" />
    <path d="M 3.375 18.375 L 9 12.75 L 13.875 17.625" />
    <path d="M 12.375 16.125 L 15.375 13.125 L 20.625 18.375" />
  </>
)

export const Inbox = icon(
  <>
    <path d="M 3.465 12.501 L 6.017 5.487 C 6.231 4.895 6.795 4.5 7.425 4.5 L 16.575 4.5 C 17.205 4.5 17.769 4.895 17.984 5.487 L 20.535 12.501 C 20.595 12.666 20.625 12.84 20.625 13.014 L 20.625 18 C 20.625 18.828 19.953 19.5 19.125 19.5 L 4.875 19.5 C 4.047 19.5 3.375 18.828 3.375 18 L 3.375 13.014 C 3.375 12.84 3.405 12.666 3.465 12.501 Z" />
    <path d="M 3.375 12.75 L 7.728 12.75 C 8.051 12.75 8.349 12.923 8.51 13.203 L 9.491 14.922 C 9.651 15.203 9.95 15.375 10.272 15.375 L 13.728 15.375 C 14.051 15.375 14.349 15.203 14.51 14.922 L 15.491 13.203 C 15.651 12.923 15.949 12.75 16.272 12.75 L 20.625 12.75" />
  </>
)

export const Info = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <line x1="12" y1="10.875" x2="12" y2="16.5" />
    <circle cx="12" cy="7.275" r="1.237" fill="currentColor" stroke="none" />
  </>
)

export const Layers = icon(
  <>
    <path d="M 12.572 3.309 L 19.052 6.82 C 19.89 7.274 19.89 8.477 19.052 8.93 L 12.572 12.441 C 12.215 12.633 11.786 12.633 11.429 12.441 L 4.949 8.93 C 4.11 8.477 4.11 7.274 4.949 6.82 L 11.429 3.309 C 11.786 3.117 12.215 3.117 12.572 3.309 Z" />
    <path d="M 3 12 L 12 16.875 L 21 12" />
    <path d="M 3 16.125 L 12 21 L 21 16.125" />
  </>
)

export const Library = icon(
  <>
    <line x1="4.125" y1="3.375" x2="4.125" y2="20.625" />
    <line x1="8.625" y1="3.375" x2="8.625" y2="20.625" />
    <path d="M 13.154 4.914 L 15.35 4.274 C 15.986 4.088 16.65 4.452 16.838 5.088 L 20.663 18.159 C 20.848 18.797 20.484 19.463 19.847 19.649 L 17.651 20.289 C 17.015 20.475 16.35 20.111 16.163 19.475 L 12.337 6.404 C 12.152 5.766 12.516 5.1 13.154 4.914 Z" />
  </>
)

export const Lightbulb = icon(
  <>
    <path d="M 9.375 13.875 C 9.375 12.9 8.7 12.15 7.875 11.4 C 6.675 10.35 6 9.6 6 8.625 A 6 6 0 0 1 18 8.625 C 18 9.6 17.325 10.35 16.125 11.4 C 15.3 12.15 14.625 12.9 14.625 13.875" />
    <line x1="9" y1="17.625" x2="15" y2="17.625" />
    <line x1="10.5" y1="21.375" x2="13.5" y2="21.375" />
  </>
)

export const Link = icon(
  <>
    <g transform="rotate(-45 12 12)">
    <path d="M 10.5 8.625 H 7.125 A 3.375 3.375 0 0 0 7.125 15.375 H 10.5" />
    <path d="M 13.5 8.625 H 16.875 A 3.375 3.375 0 0 1 16.875 15.375 H 13.5" />
    <line x1="8.625" y1="12" x2="15.375" y2="12" />
    </g>
  </>
)

export const List = icon(
  <>
    <circle cx="4.125" cy="5.625" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="4.125" cy="12" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="4.125" cy="18.375" r="1.237" fill="currentColor" stroke="none" />
    <line x1="9" y1="5.625" x2="19.875" y2="5.625" />
    <line x1="9" y1="12" x2="19.875" y2="12" />
    <line x1="9" y1="18.375" x2="19.875" y2="18.375" />
  </>
)

export const Loader = icon(
  <>
    <line x1="12" y1="7.125" x2="12" y2="3" />
    <line x1="15.447" y1="8.553" x2="18.364" y2="5.636" />
    <line x1="16.875" y1="12" x2="21" y2="12" />
    <line x1="15.447" y1="15.447" x2="18.364" y2="18.364" />
    <line x1="12" y1="16.875" x2="12" y2="21" />
    <line x1="8.553" y1="15.447" x2="5.636" y2="18.364" />
    <line x1="7.125" y1="12" x2="3" y2="12" />
    <line x1="8.553" y1="8.553" x2="5.636" y2="5.636" />
  </>
)

export const Lock = icon(
  <>
    <path d="M 7.875 10.5 V 7.5 A 4.125 4.125 0 0 1 16.125 7.5 V 10.5" />
    <rect x="4.5" y="10.5" width="15" height="10.5" rx="3" />
    <line x1="12" y1="14.625" x2="12" y2="16.875" />
  </>
)

export const Mail = icon(
  <>
    <rect x="3" y="4.875" width="18" height="14.25" rx="3" />
    <path d="M 3.096 7.14 L 12 13.5 L 20.904 7.14" />
  </>
)

export const Maximize = icon(
  <>
    <path d="M 3.375 9 L 3.375 4.875 C 3.375 4.047 4.047 3.375 4.875 3.375 L 9 3.375" />
    <path d="M 15 3.375 L 19.125 3.375 C 19.953 3.375 20.625 4.047 20.625 4.875 L 20.625 9" />
    <path d="M 20.625 15 L 20.625 19.125 C 20.625 19.953 19.953 20.625 19.125 20.625 L 15 20.625" />
    <path d="M 9 20.625 L 4.875 20.625 C 4.047 20.625 3.375 19.953 3.375 19.125 L 3.375 15" />
  </>
)

export const Menu = icon(
  <>
    <line x1="4.125" y1="5.625" x2="19.875" y2="5.625" />
    <line x1="4.125" y1="12" x2="19.875" y2="12" />
    <line x1="4.125" y1="18.375" x2="19.875" y2="18.375" />
  </>
)

export const MessageCircle = icon(<path d="M 9.45 19.725 A 8.625 8.625 0 1 0 4.275 14.55 L 3.375 20.625 Z" />)

export const Minimize = icon(
  <>
    <path d="M 8.625 3.375 L 8.625 7.125 C 8.625 7.953 7.953 8.625 7.125 8.625 L 3.375 8.625" />
    <path d="M 15.375 3.375 L 15.375 7.125 C 15.375 7.953 16.047 8.625 16.875 8.625 L 20.625 8.625" />
    <path d="M 20.625 15.375 L 16.875 15.375 C 16.047 15.375 15.375 16.047 15.375 16.875 L 15.375 20.625" />
    <path d="M 3.375 15.375 L 7.125 15.375 C 7.953 15.375 8.625 16.047 8.625 16.875 L 8.625 20.625" />
  </>
)

export const Minus = icon(<line x1="4.125" y1="12" x2="19.875" y2="12" />)

export const Monitor = icon(
  <>
    <rect x="2.625" y="3.75" width="18.75" height="12.75" rx="3" />
    <line x1="12" y1="16.5" x2="12" y2="20.25" />
    <line x1="7.875" y1="20.25" x2="16.125" y2="20.25" />
  </>
)

export const Moon = icon(<path d="M 20.25 14.25 A 8.625 8.625 0 1 1 9.75 3.75 A 7.5 7.5 0 0 0 20.25 14.25 Z" />)

export const MoreHorizontal = icon(
  <>
    <circle cx="4.5" cy="12" r="1.875" fill="currentColor" fillRule="evenodd" stroke="none" />
    <circle cx="12" cy="12" r="1.875" fill="currentColor" fillRule="evenodd" stroke="none" />
    <circle cx="19.5" cy="12" r="1.875" fill="currentColor" fillRule="evenodd" stroke="none" />
  </>
)

export const MoreVertical = icon(
  <>
    <g transform="rotate(90 12 12)">
    <circle cx="4.875" cy="12" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="19.125" cy="12" r="1.237" fill="currentColor" stroke="none" />
    </g>
  </>
)

export const Palette = icon(
  <>
    <path d="M 12 3 A 9 9 0 0 0 12 21 C 13.245 21 13.875 20.1 13.875 19.125 C 13.875 18.3 13.125 17.775 13.125 16.875 C 13.125 15.825 13.95 15 15 15 H 16.875 A 4.125 4.125 0 0 0 21 10.875 C 21 6.525 16.95 3 12 3 Z" />
    <circle cx="6.75" cy="13.5" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="7.875" cy="9" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="11.625" cy="6.75" r="1.237" fill="currentColor" stroke="none" />
    <circle cx="15.75" cy="8.25" r="1.237" fill="currentColor" stroke="none" />
  </>
)

export const Pause = icon(
  <>
    <rect x="5.25" y="4.125" width="4.5" height="15.75" rx="1.2" />
    <rect x="14.25" y="4.125" width="4.5" height="15.75" rx="1.2" />
  </>
)

export const Pencil = icon(
  <>
    <g transform="rotate(45 12 12)">
    <path d="M 9.375 15.042 L 9.375 3.375 L 14.625 3.375 L 14.625 15.375 L 13.313 18.188 C 12.792 19.302 11.208 19.302 10.688 18.188 L 9.516 15.677 C 9.423 15.479 9.375 15.261 9.375 15.042 Z" />
    <line x1="9.375" y1="7.125" x2="14.625" y2="7.125" />
    <line x1="9.375" y1="15.375" x2="14.625" y2="15.375" />
    </g>
  </>
)

export const Pipette = icon(
  <>
    <path d="M 10.409 10.94 L 5.901 15.447 L 4.841 19.16 L 8.553 18.099 L 13.061 13.592 L 10.409 10.94 Z" />
    <path d="M 10.409 10.94 L 14.121 5.636 A 3 3 0 0 1 18.365 9.879 L 13.061 13.592" />
    <line x1="8.288" y1="8.819" x2="15.182" y2="15.712" />
  </>
)

export const Play = icon(<path d="M 9.806 5.592 L 17.886 10.734 C 18.813 11.324 18.813 12.677 17.886 13.266 L 9.806 18.408 C 8.807 19.044 7.5 18.326 7.5 17.142 L 7.5 6.858 C 7.5 5.675 8.807 4.956 9.806 5.592 Z" />)

export const Plus = icon(
  <>
    <line x1="12" y1="4.125" x2="12" y2="19.875" />
    <line x1="4.125" y1="12" x2="19.875" y2="12" />
  </>
)

export const Rectangle = icon(<rect x="3" y="5.625" width="18" height="12.75" rx="3" />)

export const Refresh = icon(
  <>
    <path d="M 20.625 12 A 8.625 8.625 0 1 1 12 3.375 C 14.4 3.375 16.65 4.35 18.375 6 L 20.625 8.25" />
    <path d="M 20.625 3.375 L 20.625 8.25 L 15.75 8.25" />
  </>
)

export const Rocket = icon(
  <>
    <path d="M 19.688 4.313 C 20.438 8.625 18.938 12 16.313 14.625 L 13.688 17.25 L 6.75 10.313 L 9.375 7.688 C 12 5.063 15.375 3.563 19.688 4.313 Z" />
    <path d="M 9.188 7.875 L 5.438 7.875 L 3.375 10.125 L 7.688 11.25 M 16.125 14.813 L 16.125 18.563 L 13.875 20.625 L 12.75 16.313" />
    <circle cx="14.25" cy="9.75" r="1.875" />
    <path d="M 8.063 15.938 L 6.75 17.25" />
  </>
)

export const RotateCcw = icon(
  <>
    <path d="M 10.5 4.5 A 8.25 8.25 0 1 1 3.75 12.75" />
    <path d="M 14.25 2.625 L 10.5 4.5 L 14.25 6.375" />
  </>
)

export const Scaling = icon(
  <>
    <rect x="3.75" y="12.75" width="7.5" height="7.5" rx="1.5" />
    <path d="M 3.75 8.625 L 3.75 3.75 L 8.625 3.75" />
    <path d="M 15.375 20.25 L 20.25 20.25 L 20.25 15.375" />
    <line x1="13.875" y1="10.125" x2="20.25" y2="3.75" />
    <path d="M 15 3.75 L 20.25 3.75 L 20.25 9" />
  </>
)

export const Search = icon(
  <>
    <circle cx="10.5" cy="10.5" r="7.125" />
    <line x1="15.563" y1="15.563" x2="20.625" y2="20.625" />
  </>
)

export const Settings = icon(
  <>
    <path d="M 9.995 4.904 L 9.947 3.969 C 9.917 3.369 10.395 2.865 10.995 2.865 L 13.005 2.865 C 13.605 2.865 14.083 3.369 14.054 3.969 L 14.006 4.904 C 13.986 5.298 14.189 5.669 14.529 5.867 L 16.047 6.743 C 16.389 6.939 16.812 6.929 17.142 6.714 L 17.929 6.205 C 18.434 5.88 19.109 6.042 19.409 6.563 L 20.414 8.303 C 20.714 8.823 20.517 9.489 19.983 9.762 L 19.149 10.19 C 18.798 10.368 18.578 10.73 18.578 11.124 L 18.578 12.876 C 18.578 13.27 18.798 13.632 19.149 13.811 L 19.983 14.238 C 20.517 14.511 20.714 15.177 20.414 15.698 L 19.409 17.438 C 19.109 17.958 18.434 18.12 17.929 17.795 L 17.142 17.286 C 16.812 17.072 16.389 17.061 16.047 17.258 L 14.529 18.134 C 14.189 18.332 13.986 18.702 14.006 19.097 L 14.054 20.031 C 14.083 20.631 13.605 21.135 13.005 21.135 L 10.995 21.135 C 10.395 21.135 9.917 20.631 9.947 20.031 L 9.995 19.097 C 10.014 18.702 9.812 18.332 9.471 18.134 L 7.953 17.258 C 7.611 17.061 7.188 17.072 6.858 17.286 L 6.07 17.795 C 5.567 18.12 4.892 17.958 4.592 17.438 L 3.587 15.698 C 3.286 15.177 3.483 14.511 4.017 14.238 L 4.851 13.811 C 5.202 13.632 5.423 13.27 5.423 12.876 L 5.423 11.124 C 5.423 10.73 5.202 10.368 4.851 10.19 L 4.017 9.762 C 3.483 9.489 3.286 8.823 3.587 8.303 L 4.592 6.563 C 4.892 6.042 5.567 5.88 6.07 6.205 L 6.858 6.714 C 7.188 6.929 7.611 6.939 7.953 6.743 L 9.471 5.867 C 9.812 5.669 10.014 5.298 9.995 4.904 Z" />
    <circle cx="12" cy="12" r="3" />
  </>
)

export const Shield = icon(<path d="M 7.5 3.75 L 16.5 3.75 A 3 3 0 0 1 19.5 6.75 L 19.5 9.788 C 19.5 12.03 19.5 14.708 12 21 C 4.5 14.708 4.5 12.03 4.5 9.788 L 4.5 6.75 A 3 3 0 0 1 7.5 3.75 Z" />)

export const SidebarLeft = icon(
  <>
    <rect x="3.375" y="4.125" width="17.25" height="15.75" rx="3" />
    <line x1="9" y1="4.125" x2="9" y2="19.875" />
  </>
)

export const SidebarRight = icon(
  <>
    <rect x="3.375" y="4.125" width="17.25" height="15.75" rx="3" />
    <line x1="15" y1="4.125" x2="15" y2="19.875" />
  </>
)

export const SkipForward = icon(
  <>
    <path d="M 6.477 6.122 L 13.209 10.766 C 14.074 11.361 14.074 12.639 13.209 13.235 L 6.477 17.879 C 5.481 18.564 4.125 17.852 4.125 16.644 L 4.125 7.356 C 4.125 6.149 5.481 5.436 6.477 6.122 Z" />
    <line x1="19.5" y1="4.5" x2="19.5" y2="19.5" />
  </>
)

export const Sliders = icon(
  <>
    <line x1="3.375" y1="7.125" x2="11.625" y2="7.125" />
    <circle cx="14.625" cy="7.125" r="3" />
    <line x1="17.625" y1="7.125" x2="20.625" y2="7.125" />
    <line x1="3.375" y1="16.875" x2="6.375" y2="16.875" />
    <circle cx="9.375" cy="16.875" r="3" />
    <line x1="12.375" y1="16.875" x2="20.625" y2="16.875" />
  </>
)

export const Square = icon(<rect x="3.75" y="3.75" width="16.5" height="16.5" rx="3" />)

export const Star = icon(<path d="M 12.681 4.851 L 14.469 8.729 C 14.578 8.966 14.804 9.128 15.062 9.159 L 19.302 9.662 C 19.937 9.737 20.192 10.522 19.722 10.958 L 16.589 13.856 C 16.397 14.033 16.311 14.297 16.362 14.553 L 17.193 18.74 C 17.319 19.368 16.65 19.853 16.092 19.54 L 12.366 17.456 C 12.138 17.328 11.862 17.328 11.634 17.456 L 7.908 19.54 C 7.35 19.853 6.681 19.368 6.807 18.74 L 7.638 14.553 C 7.689 14.297 7.604 14.033 7.412 13.856 L 4.278 10.958 C 3.809 10.522 4.064 9.737 4.698 9.662 L 8.939 9.159 C 9.197 9.128 9.422 8.966 9.531 8.729 L 11.319 4.851 C 11.587 4.271 12.413 4.271 12.681 4.851 Z" />)

export const Sun = icon(
  <>
    <circle cx="12" cy="12" r="4.125" />
    <line x1="12" y1="4.875" x2="12" y2="3" />
    <line x1="17.038" y1="6.962" x2="18.364" y2="5.636" />
    <line x1="19.125" y1="12" x2="21" y2="12" />
    <line x1="17.038" y1="17.038" x2="18.364" y2="18.364" />
    <line x1="12" y1="19.125" x2="12" y2="21" />
    <line x1="6.962" y1="17.038" x2="5.636" y2="18.364" />
    <line x1="4.875" y1="12" x2="3" y2="12" />
    <line x1="6.962" y1="6.962" x2="5.636" y2="5.636" />
  </>
)

export const Tag = icon(
  <>
    <path d="M 6.375 3.375 L 10.758 3.375 C 11.553 3.375 12.317 3.691 12.879 4.254 L 18.504 9.879 C 19.676 11.051 19.676 12.949 18.504 14.121 L 14.121 18.504 C 12.949 19.676 11.051 19.676 9.879 18.504 L 4.254 12.879 C 3.691 12.317 3.375 11.553 3.375 10.758 L 3.375 6.375 C 3.375 4.718 4.718 3.375 6.375 3.375 Z" />
    <circle cx="8.25" cy="8.25" r="1.237" fill="currentColor" stroke="none" />
  </>
)

export const TrendingUp = icon(
  <>
    <path d="M 2.625 18 L 9 11.625 L 13.125 15.75 L 21 7.875" />
    <path d="M 15.375 7.875 L 21 7.875 L 21 13.5" />
  </>
)

export const User = icon(
  <>
    <circle cx="12" cy="7.5" r="4.125" />
    <path d="M 4.125 20.625 C 4.95 16.725 8.1 14.25 12 14.25 C 15.9 14.25 19.05 16.725 19.875 20.625" />
  </>
)

export const Users = icon(
  <>
    <circle cx="9" cy="7.875" r="3.75" />
    <path d="M 2.625 20.25 C 3.375 16.875 5.85 14.625 9 14.625 C 12.15 14.625 14.625 16.875 15.375 20.25" />
    <path d="M 15.375 4.275 A 3.75 3.75 0 0 1 15.375 11.475" />
    <path d="M 17.625 15 C 19.35 15.75 20.55 17.7 21 20.25" />
  </>
)

export const fluidIcons: Record<IconName, IconComponent> = {
  "chevron-right": ChevronRight,
  "chevron-down": ChevronDown,
  x: Close,
  copy: Copy,
  menu: Menu,
  dot: Bullet,
  monitor: Monitor,
  sun: Sun,
  moon: Moon,
  "rectangle-horizontal": Rectangle,
  circle: Circle,
  square: Square,
  "square-library": Library,
  clock: Clock,
  star: Star,
  settings: Settings,
  plus: Plus,
  "arrow-left": ArrowLeft,
  "arrow-right": ArrowRight,
  "arrow-up": ArrowUp,
  "arrow-down": ArrowDown,
  search: Search,
  loader: Loader,
  users: Users,
  lock: Lock,
  mail: Mail,
  bell: Bell,
  shield: Shield,
  palette: Palette,
  lightbulb: Lightbulb,
  rocket: Rocket,
  heart: Heart,
  paintbrush: Brush,
  brain: Brain,
  globe: Globe,
  user: User,
  image: Image,
  link: Link,
  check: Check,
  "rotate-ccw": RotateCcw,
  play: Play,
  pause: Pause,
  pipette: Pipette,
  home: Home,
  "message-circle": MessageCircle,
  inbox: Inbox,
  pencil: Pencil,
  scaling: Scaling,
  "skip-forward": SkipForward,
  "corner-down-right": CornerDownRight,
  "corner-down-left": CornerDownLeft,
  "panel-left": SidebarLeft,
  "panel-right": SidebarRight,
  "chevrons-up-down": ChevronsUpDown,
  "more-horizontal": MoreHorizontal,
  "more-vertical": MoreVertical,
  calendar: Calendar,
  folder: Folder,
  "sliders-horizontal": Sliders,
  info: Info,
  "circle-alert": AlertCircle,
  file: File,
  minus: Minus,
  maximize: Maximize,
  minimize: Minimize,
  "grip-vertical": GripVertical,
  tag: Tag,
  filter: Filter,
}
