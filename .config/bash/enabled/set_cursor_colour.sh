#!/bin/bash

# set_cursor_colour

# Only emit escape codes to a terminal; stray stdout corrupts protocols
# that run over ssh (Zed remote server, scp, rsync)
[[ -t 1 ]] || return 0

# tmux
if [[ ${TMUX-} ]]; then
  # cursor shape is a short underscore
  # see .vim/rc6.d/colours.vim for codes
  # solid block
  printf '\033Ptmux;\033\033[2 q\033\\'
  # cursor color
  printf '\033Ptmux;\033\033]12;orange\007\033\\'
else
  # rxvt
  printf '\033]12;red\007'
fi
