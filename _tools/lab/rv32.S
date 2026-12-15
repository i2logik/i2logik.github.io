.text
ftruncate64:
    nop
    nop
    nop
    nop
    li a7, 46
    ecall

openat:
    bnez a1, 1f
    li a0, -14
    j 2f
1:  li a7, 56
    ecall
2:
