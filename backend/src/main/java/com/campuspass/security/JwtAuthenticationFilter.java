package com.campuspass.security;

import com.campuspass.common.ApiErrorWriter;
import com.campuspass.user.entity.SysUser;
import com.campuspass.user.mapper.SysUserMapper;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

/**
 * 解析 Authorization: Bearer <token>，验签并核对 Redis 会话，通过后写入 SecurityContext。
 */
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final String BEARER_PREFIX = "Bearer ";

    private final JwtService jwtService;
    private final SessionStore sessionStore;
    private final SysUserMapper userMapper;
    private final ApiErrorWriter errorWriter;

    public JwtAuthenticationFilter(JwtService jwtService,
                                   SessionStore sessionStore,
                                   SysUserMapper userMapper,
                                   ApiErrorWriter errorWriter) {
        this.jwtService = jwtService;
        this.sessionStore = sessionStore;
        this.userMapper = userMapper;
        this.errorWriter = errorWriter;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.startsWith(BEARER_PREFIX)) {
            filterChain.doFilter(request, response);
            return;
        }

        JwtService.JwtPayload payload;
        try {
            payload = jwtService.parse(header.substring(BEARER_PREFIX.length()));
        } catch (JwtException | IllegalArgumentException e) {
            errorWriter.write(response, HttpStatus.UNAUTHORIZED, "登录凭证无效，请重新登录");
            return;
        }

        if (!sessionStore.isActive(payload.userId(), payload.sessionId())) {
            errorWriter.write(response, HttpStatus.UNAUTHORIZED, "登录已失效，请重新登录");
            return;
        }

        SysUser user = userMapper.selectById(payload.userId());
        if (user == null) {
            errorWriter.write(response, HttpStatus.UNAUTHORIZED, "登录已失效，请重新登录");
            return;
        }
        if (!Integer.valueOf(1).equals(user.getStatus())) {
            errorWriter.write(response, HttpStatus.FORBIDDEN, "账号已被禁用");
            return;
        }

        List<SimpleGrantedAuthority> authorities = payload.roles().stream()
                .map(role -> new SimpleGrantedAuthority("ROLE_" + role))
                .toList();

        var authentication = new UsernamePasswordAuthenticationToken(
                new AuthPrincipal(payload.userId(), payload.username(), payload.roles()),
                null,
                authorities);
        SecurityContextHolder.getContext().setAuthentication(authentication);

        filterChain.doFilter(request, response);
    }
}
