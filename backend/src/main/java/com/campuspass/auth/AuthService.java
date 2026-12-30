package com.campuspass.auth;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.campuspass.auth.dto.LoginRequest;
import com.campuspass.auth.dto.LoginResponse;
import com.campuspass.auth.dto.UserView;
import com.campuspass.common.ApiException;
import com.campuspass.security.AuthPrincipal;
import com.campuspass.security.JwtService;
import com.campuspass.security.SessionStore;
import com.campuspass.user.entity.SysUser;
import com.campuspass.user.mapper.SysRoleMapper;
import com.campuspass.user.mapper.SysUserMapper;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class AuthService {

    private final SysUserMapper userMapper;
    private final SysRoleMapper roleMapper;
    private final PasswordEncoder passwordEncoder;
    private final SessionStore sessionStore;
    private final JwtService jwtService;

    public AuthService(SysUserMapper userMapper,
                       SysRoleMapper roleMapper,
                       PasswordEncoder passwordEncoder,
                       SessionStore sessionStore,
                       JwtService jwtService) {
        this.userMapper = userMapper;
        this.roleMapper = roleMapper;
        this.passwordEncoder = passwordEncoder;
        this.sessionStore = sessionStore;
        this.jwtService = jwtService;
    }

    public LoginResponse login(LoginRequest request) {
        SysUser user = userMapper.selectOne(new LambdaQueryWrapper<SysUser>()
                .eq(SysUser::getUsername, request.username()));

        if (user == null || !passwordEncoder.matches(request.password(), user.getPassword())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "用户名或密码错误");
        }
        if (!Integer.valueOf(1).equals(user.getStatus())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "账号已被禁用");
        }

        List<String> roles = roleMapper.selectCodesByUserId(user.getId());
        String sessionId = sessionStore.create(user.getId());
        String token = jwtService.issue(user.getId(), user.getUsername(), roles, sessionId);

        return new LoginResponse(token, "Bearer", jwtService.ttlSeconds(), toView(user, roles));
    }

    public UserView me(AuthPrincipal principal) {
        SysUser user = userMapper.selectById(principal.id());
        if (user == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "用户不存在");
        }
        return toView(user, roleMapper.selectCodesByUserId(user.getId()));
    }

    public void logout(AuthPrincipal principal) {
        sessionStore.delete(principal.id());
    }

    private UserView toView(SysUser user, List<String> roles) {
        return new UserView(user.getId(), user.getUsername(), user.getNickname(), roles);
    }
}
