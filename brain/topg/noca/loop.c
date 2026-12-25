// NOCA의 조작 프로그램은 모든 네트워크에 문을 엶(0.0.0.0:8000에서 8002, 바꿀 설정이 없음). 이것을 끼워 이 Mac 안에서만(127.0.0.1), 정해 준 포트로 열게 함.
// TOPG_BIND="8002:51234": 8002로 열려는 것을 127.0.0.1:51234로. 만들기: app/build.sh
// 그리고 화면 프로그램이 찍는 그림의 크기를 정함 (topg_picture).
#include <CoreGraphics/CoreGraphics.h>
#include <netinet/in.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/socket.h>
#include <unistd.h>
static int from, to;
__attribute__((constructor)) static void setup(void) {
    const char *v = getenv("TOPG_BIND");
    if (v) sscanf(v, "%d:%d", &from, &to);
    if (getenv("_PYI_APPLICATION_HOME_DIR")) {   // 묶음 프로그램의 진짜 몸통: 여기서 켜는 셸과 앱에는 물려주지 않음
        unsetenv("TOPG_BIND");
        unsetenv("DYLD_INSERT_LIBRARIES");
    }
}
static int here(int s, const struct sockaddr *a, socklen_t n) {
    if (to && a && a->sa_family == AF_INET && n >= sizeof(struct sockaddr_in) && ntohs(((const struct sockaddr_in *)a)->sin_port) == from) {
        struct sockaddr_in in = *(const struct sockaddr_in *)a;
        in.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        in.sin_port = htons(to);
        return bind(s, (struct sockaddr *)&in, sizeof in);
    }
    return bind(s, a, n);
}

// 화면 프로그램은 화면의 진짜 픽셀대로 찍음 (레티나면 가로세로 두 배). Claude는 그렇게 큰 그림을 줄여서 보고 위치도 줄인 그림의 것으로 말하는데, NOCA는 찍은 그림의 것으로 알아들어
// 옆의 것을 누름 (2026-12-24: 1.27배 어긋나 계산기 대신 Chrome을 눌렀음). 그래서 Claude가 줄이지 않는 크기로 찍게 함: 긴 변 2576까지, 28픽셀 칸 4784개까지 (Claude 4.7 이후의 모델).
// 화면이 여럿이면 NOCA는 합쳐서 한 장으로 찍으므로 합친 크기(all)로 셈. 레티나의 두 배는 쓰지 않음: 그림이 네 배라 일이 길어지면 NOCA의 요청이 한도(25MB)를 넘음.
// NOCA는 가로와 세로의 배율이 똑같아야 받아 주므로, 둘 다 나누어떨어지는 크기만 고름.
static int patches(int all, int w, int now) { return (int)(((long long)all * now + (long long)w * 28 - 1) / ((long long)w * 28)); }   // all 을 now/w 배로 줄였을 때의 칸 수
void topg_picture(int w, int h, int all_w, int all_h, int *out_w, int *out_h) {
    int g = w, r = h;
    while (r) { int t = g % r; g = r; r = t; }
    int j = g;
    for (; j > 1; j--) {
        int a = patches(all_w, w, w / g * j), b = patches(all_h, h, h / g * j);
        if (a <= 92 && b <= 92 && a * b <= 4784) break;
    }
    *out_w = w / g * j, *out_h = h / g * j;
}
static void picture(CGDisplayModeRef m, int *w, int *h) {
    CGDirectDisplayID ids[32];
    uint32_t n = 0;
    CGRect all = CGRectNull;
    if (CGGetActiveDisplayList(32, ids, &n) == kCGErrorSuccess) for (uint32_t i = 0; i < n; i++) all = CGRectUnion(all, CGDisplayBounds(ids[i]));
    int mw = (int)CGDisplayModeGetWidth(m), mh = (int)CGDisplayModeGetHeight(m);
    if (n == 0) all = CGRectMake(0, 0, mw, mh);
    topg_picture(mw, mh, (int)all.size.width, (int)all.size.height, w, h);
}
static size_t shown_w(CGDisplayModeRef m) { int w, h; picture(m, &w, &h); return (size_t)w; }
static size_t shown_h(CGDisplayModeRef m) { int w, h; picture(m, &w, &h); return (size_t)h; }

__attribute__((used, section("__DATA,__interpose"))) static const struct { const void *new, *old; } swap[] = {
    {(const void *)here, (const void *)bind},
    {(const void *)shown_w, (const void *)CGDisplayModeGetPixelWidth},
    {(const void *)shown_h, (const void *)CGDisplayModeGetPixelHeight},
};
