package com.campuspass.user.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.campuspass.user.entity.SysRole;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface SysRoleMapper extends BaseMapper<SysRole> {

    @Select("""
            SELECT r.code
            FROM sys_role r
                     JOIN sys_user_role ur ON ur.role_id = r.id
            WHERE ur.user_id = #{userId}
            ORDER BY r.id
            """)
    List<String> selectCodesByUserId(@Param("userId") Long userId);
}
